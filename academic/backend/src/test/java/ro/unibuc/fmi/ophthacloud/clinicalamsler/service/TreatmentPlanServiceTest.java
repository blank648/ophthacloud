package ro.unibuc.fmi.ophthacloud.clinicalamsler.service;

import java.time.*;
import java.util.*;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.*;
import org.mockito.ArgumentCaptor;
import org.springframework.security.access.AccessDeniedException;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.api.TargetEye;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.dto.*;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.entity.*;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.repository.*;
import ro.unibuc.fmi.ophthacloud.common.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.*;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.*;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class TreatmentPlanServiceTest {
    private final Clock clock = Clock.fixed(Instant.parse("2026-03-01T12:00:00Z"), ZoneId.of("Europe/Bucharest"));
    private final LocalDate spring = LocalDate.of(2026, 3, 29);
    private final UUID patient = UUID.randomUUID(), doctor = UUID.randomUUID(), visit = UUID.randomUUID();
    private final ConsultationEntity consultation = new ConsultationEntity(
            new CreateConsultationRequest(visit, "1", "1", null, null, null, "H40"), "H40");
    private final ConsultationRepository consultations = mock(ConsultationRepository.class);
    private final TreatmentPlanRepository plans = mock(TreatmentPlanRepository.class);
    private final PatientBookingQueryService booking = mock(PatientBookingQueryService.class);
    private final CurrentUserProvider current = mock(CurrentUserProvider.class);
    private final TreatmentPlanService service = new TreatmentPlanService(plans,
            new ClinicalAccess(consultations, booking, current), clock);

    private void signIn(UUID id, UserRole role) {
        when(current.currentUser()).thenReturn(new AuthenticatedUser(id, "user@example.test", role));
    }

    private void setupVisit() {
        signIn(doctor, UserRole.DOCTOR);
        when(consultations.findById(consultation.getId())).thenReturn(Optional.of(consultation));
        when(booking.findAppointmentById(visit)).thenReturn(Optional.of(
                new AppointmentSnapshotDto(visit, patient, doctor, clock.instant(), 30, AppointmentStatus.COMPLETED)));
        when(booking.hasMedicalConsent(patient)).thenReturn(true);
    }

    private CreateTreatmentPlanRequest request(List<String> hours, UUID replaces) {
        return new CreateTreatmentPlanRequest(consultation.getId(), "Timolol", TargetEye.AO, 1,
                hours, spring.minusDays(2), spring.plusDays(2), replaces);
    }

    private TreatmentPlanDto savedPlan() {
        var saved = ArgumentCaptor.forClass(TreatmentPlanEntity.class);
        verify(plans).save(saved.capture());
        return saved.getValue().details();
    }

    @Test
    void derivesPatientAndSortsSchedule() {
        setupVisit();
        var response = service.create(request(List.of("23:59", "00:00"), null));
        var dto = savedPlan();
        assertThat(response).isEqualTo(new CreateTreatmentPlanResponse(dto.planId(), patient, List.of()));
        assertThat(dto).isEqualTo(new TreatmentPlanDto(response.planId(), consultation.getId(), patient, "Timolol",
                TargetEye.AO, 1, List.of("00:00", "23:59"), spring.minusDays(2), spring.plusDays(2),
                clock.instant(), null, true));
    }

    static Stream<List<String>> invalidHours() {
        return Stream.of(null, List.of(), Arrays.asList("10:00", null), List.of("8:00"), List.of("10:5"),
                List.of("24:00"), List.of("12:60"), List.of("10:00", "10:00"));
    }

    @ParameterizedTest
    @MethodSource("invalidHours")
    void rejectsInvalidSchedule(List<String> hours) {
        setupVisit();
        assertThatThrownBy(() -> service.create(request(hours, null))).isInstanceOf(BusinessRuleException.class)
                .extracting("code").isEqualTo("INVALID_SCHEDULE_HOURS");
        verifyNoInteractions(plans);
    }

    @Test
    void rejectsCollisionInsideRangeOnBucharestSpringTransition() {
        setupVisit();
        assertThatThrownBy(() -> service.create(request(List.of("03:30", "04:30"), null)))
                .isInstanceOf(BusinessRuleException.class).extracting("code").isEqualTo("AMBIGUOUS_DST_SCHEDULE");
        verifyNoInteractions(plans);
    }

    @Test
    void resolvesGapAndOverlapOnInclusiveBoundaries() {
        var hours = List.of("03:30", "04:30");
        for (var start : List.of(spring.minusDays(1), spring)) {
            assertThatThrownBy(() -> PlanSchedule.validate(hours, start, spring, clock.getZone()))
                    .isInstanceOf(BusinessRuleException.class).extracting("code").isEqualTo("AMBIGUOUS_DST_SCHEDULE");
        }
        var fall = LocalDate.of(2026, 10, 25);
        assertThat(PlanSchedule.validate(hours, spring.plusDays(1), fall, clock.getZone())).isEqualTo(hours);
        assertThat(PlanSchedule.validate(List.of("02:30", "03:30"), spring, spring, clock.getZone()))
                .containsExactly("02:30", "03:30");
    }

    @Test
    void rejectsReversedDatesAndNonpositiveDose() {
        setupVisit();
        var reversed = new CreateTreatmentPlanRequest(consultation.getId(), "Timolol", TargetEye.AO, 1,
                List.of("12:00"), spring, spring.minusDays(1), null);
        assertThatThrownBy(() -> service.create(reversed)).isInstanceOf(BusinessRuleException.class)
                .extracting("code").isEqualTo("INVALID_PLAN_DATES");
        var noDose = new CreateTreatmentPlanRequest(consultation.getId(), "Timolol", TargetEye.AO, 0,
                List.of("12:00"), spring, spring, null);
        assertThatThrownBy(() -> service.create(noDose)).isInstanceOf(BusinessRuleException.class)
                .extracting("code").isEqualTo("INVALID_DOSE");
        verifyNoInteractions(plans);
    }

    @Test
    void replacementStopsLockedPlanAtNewPlansActivation() {
        setupVisit();
        var previous = new TreatmentPlanEntity(request(List.of("10:00"), null), patient, List.of("10:00"),
                clock.instant().minusSeconds(60));
        when(plans.findByIdAndPatientId(previous.getId(), patient)).thenReturn(Optional.of(previous));
        var request = request(List.of("10:05"), previous.getId());
        when(plans.overlapping(patient, request.startDate(), request.endDate())).thenReturn(List.of(previous));
        assertThat(service.create(request).clinicalWarnings()).isEmpty();
        var replacement = savedPlan();
        assertThat(previous.details().active()).isFalse();
        assertThat(previous.details().stoppedAt()).isEqualTo(replacement.activatedAt());
        assertThat(replacement.active()).isTrue();
        assertThat(replacement.stoppedAt()).isNull();
        assertThat(replacement.planId()).isNotEqualTo(previous.getId());
    }

    @ParameterizedTest
    @CsvSource({"OD,OD,10:00,true", "AO,OD,10:05,true", "OS,AO,09:51,true", "AO,AO,10:09,true",
            "OD,OS,10:05,false", "OS,OS,10:10,false", "AO,OD,09:45,false"})
    void warnsForDosesLessThanTenMinutesApartOnAnOverlappingEye(TargetEye existingEye, TargetEye newEye,
            String hour, boolean warningExpected) {
        setupVisit();
        var existingRequest = new CreateTreatmentPlanRequest(consultation.getId(), "Timolol 0.5%", existingEye, 1,
                List.of("10:00"), spring.minusDays(1), spring, null);
        var existing = new TreatmentPlanEntity(existingRequest, patient, existingRequest.scheduleHours(), clock.instant());
        var next = new CreateTreatmentPlanRequest(consultation.getId(), "Alt colir", newEye, 1,
                List.of(hour), spring, spring.plusDays(1), null);
        when(plans.overlapping(patient, next.startDate(), next.endDate())).thenReturn(List.of(existing));
        var warnings = service.create(next).clinicalWarnings();
        if (warningExpected) {
            assertThat(warnings).singleElement().asString().contains("Timolol 0.5%", "10:00", "10 minute");
        } else {
            assertThat(warnings).isEmpty();
        }
        verify(plans).save(any());
    }

    @Test
    void replacementHidesForeignOrMissingPlanAndRejectsStoppedPlan() {
        setupVisit();
        var previous = new TreatmentPlanEntity(request(List.of("10:00"), null), patient, List.of("10:00"), clock.instant());
        previous.stop(clock.instant());
        var request = request(List.of("21:00"), previous.getId());
        assertThatThrownBy(() -> service.create(request)).isInstanceOf(ResourceNotFoundException.class);
        when(plans.findByIdAndPatientId(previous.getId(), patient)).thenReturn(Optional.of(previous));
        assertThatThrownBy(() -> service.create(request)).isInstanceOf(ConflictException.class)
                .extracting("code").isEqualTo("PLAN_ALREADY_STOPPED");
        verify(plans, never()).save(any());
    }

    @Test
    void requiresConsultationItsAppointmentAndScheduledDoctor() {
        var request = request(List.of("10:00"), null);
        assertThatThrownBy(() -> service.create(request)).isInstanceOf(ResourceNotFoundException.class);
        when(consultations.findById(consultation.getId())).thenReturn(Optional.of(consultation));
        assertThatThrownBy(() -> service.create(request)).isInstanceOf(ResourceNotFoundException.class);
        setupVisit();
        signIn(UUID.randomUUID(), UserRole.DOCTOR);
        assertThatThrownBy(() -> service.create(request)).isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(plans);
    }

    @Test
    void patientListUsesOwnProfileRegardlessOfRequestedPatient() {
        var user = UUID.randomUUID();
        signIn(user, UserRole.PATIENT);
        when(booking.findPatientIdByUserId(user)).thenReturn(Optional.of(patient));
        service.list(UUID.randomUUID(), true);
        verify(plans).listForPatient(patient, true);
        verifyNoMoreInteractions(plans);
        verify(booking, never()).hasMedicalConsent(any());
    }

    @Test
    void doctorListRequiresPatientAndAssignment() {
        signIn(doctor, UserRole.DOCTOR);
        assertThatThrownBy(() -> service.list(null, false)).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> service.list(patient, false)).isInstanceOf(ResourceNotFoundException.class);
        verifyNoInteractions(plans);
        when(booking.isDoctorAssignedToPatient(doctor, patient)).thenReturn(true);
        when(booking.hasMedicalConsent(patient)).thenReturn(true);
        service.list(patient, false);
        verify(plans).listForPatient(patient, false);
    }

    @Test
    void doctorCannotCreateOrListPlansBeforeConsent() {
        setupVisit();
        when(booking.isDoctorAssignedToPatient(doctor, patient)).thenReturn(true);
        when(booking.hasMedicalConsent(patient)).thenReturn(false);
        assertThatThrownBy(() -> service.create(request(List.of("10:00"), null)))
                .isInstanceOf(BusinessRuleException.class).extracting("code").isEqualTo("CONSENT_REQUIRED");
        assertThatThrownBy(() -> service.list(patient, false))
                .isInstanceOf(BusinessRuleException.class).extracting("code").isEqualTo("CONSENT_REQUIRED");
        verifyNoInteractions(plans);
    }
}
