package ro.unibuc.fmi.ophthacloud.clinicalamsler.service;

import jakarta.validation.Validation;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import org.hibernate.exception.ConstraintViolationException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.controller.ClinicalController;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.*;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.dto.*;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.entity.ConsultationEntity;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.repository.ConsultationRepository;
import ro.unibuc.fmi.ophthacloud.common.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.*;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.*;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class ConsultationServiceTest {
    private final UUID doctor = UUID.randomUUID(), patient = UUID.randomUUID(), visit = UUID.randomUUID();
    private final ConsultationRepository consultations = mock(ConsultationRepository.class);
    private final PatientBookingQueryService booking = mock(PatientBookingQueryService.class);
    private final CurrentUserProvider current = () -> new AuthenticatedUser(doctor, "doctor@example.test", UserRole.DOCTOR);
    private final ConsultationService service = new ConsultationService(consultations,
            new ClinicalAccess(consultations, booking, current), booking);

    private AppointmentSnapshotDto appointment(UUID owner, AppointmentStatus status) {
        var appointment = new AppointmentSnapshotDto(visit, patient, owner, Instant.EPOCH, 30, status);
        when(booking.findAppointmentById(visit)).thenReturn(Optional.of(appointment));
        when(booking.hasMedicalConsent(patient)).thenReturn(true);
        return appointment;
    }

    private CreateConsultationRequest request(String code) {
        return new CreateConsultationRequest(visit, "0.8 cc", "0.9 cc", new BigDecimal("19.5"),
                new BigDecimal("18.0"), null, code);
    }

    @Test
    void savesNormalizedDiagnosisAndCompletesVisit() {
        var visitData = appointment(doctor, AppointmentStatus.SCHEDULED);
        var response = service.create(request(" h40.1 "));
        var saved = ArgumentCaptor.forClass(ConsultationEntity.class);
        var order = inOrder(consultations, booking);
        order.verify(consultations).saveAndFlush(saved.capture());
        order.verify(booking).markAppointmentCompleted(visit);
        assertThat(saved.getValue().details(visitData)).isEqualTo(new ConsultationDto(response.consultationId(),
                visit, patient, doctor, "0.8 cc", "0.9 cc", new BigDecimal("19.5"), new BigDecimal("18.0"), null, "H40.1"));
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"H4.0", "H40.", "H40.12345", "H40-1"})
    void rejectsInvalidIcd10(String code) {
        appointment(doctor, AppointmentStatus.SCHEDULED);
        assertThatThrownBy(() -> service.create(request(code))).isInstanceOf(BusinessRuleException.class)
                .extracting("code").isEqualTo("INVALID_ICD10");
        verifyNoInteractions(consultations);
        verify(booking, never()).markAppointmentCompleted(any());
    }

    @Test
    void requestValidationEnforcesAcuityAndDatabasePressurePrecisionForBothEyes() {
        try (var factory = Validation.buildDefaultValidatorFactory()) {
            var validator = factory.getValidator();
            var valid = new CreateConsultationRequest(visit, "x".repeat(16), "1", BigDecimal.ZERO,
                    new BigDecimal("999.9"), null, "H40");
            assertThat(validator.validate(valid)).isEmpty();
            var invalid = new CreateConsultationRequest(visit, " ", "x".repeat(17), new BigDecimal("-0.1"),
                    new BigDecimal("1000.0"), null, "H40");
            assertThat(validator.validate(invalid)).extracting(v -> v.getPropertyPath().toString())
                    .containsExactlyInAnyOrder("vaOd", "vaOs", "iopOd", "iopOs");
            var invalidScale = new CreateConsultationRequest(visit, "1", "1", new BigDecimal("9.99"), null, null, "H40");
            assertThat(validator.validate(invalidScale)).extracting(v -> v.getPropertyPath().toString())
                    .containsExactlyInAnyOrder("iopOd", "iopOs");
        }
    }

    @Test
    void rejectsAnotherDoctorsVisit() {
        appointment(UUID.randomUUID(), AppointmentStatus.SCHEDULED);
        assertThatThrownBy(() -> service.create(request("H40"))).isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(consultations);
    }

    @Test
    void missingAppointmentIsNotFound() {
        assertThatThrownBy(() -> service.create(request("H40"))).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void cannotDocumentNoShow() {
        appointment(doctor, AppointmentStatus.NO_SHOW);
        assertThatThrownBy(() -> service.create(request("H40"))).isInstanceOf(BusinessRuleException.class)
                .extracting("code").isEqualTo("APPOINTMENT_NOT_DOCUMENTABLE");
        verifyNoInteractions(consultations);
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void mapsExistingAndConcurrentDuplicates(boolean concurrent) {
        appointment(doctor, AppointmentStatus.COMPLETED);
        if (concurrent) {
            when(consultations.saveAndFlush(any())).thenThrow(new DataIntegrityViolationException("duplicate",
                    new ConstraintViolationException("duplicate", null, "consultations_appointment_id_key")));
        } else {
            when(consultations.existsByAppointmentId(visit)).thenReturn(true);
        }
        assertThatThrownBy(() -> service.create(request("H40"))).isInstanceOf(ConflictException.class)
                .extracting("code").isEqualTo("CONSULTATION_EXISTS");
        verify(booking, never()).markAppointmentCompleted(any());
    }

    private MockMvc lookupApi() {
        return MockMvcBuilders.standaloneSetup(new ClinicalController(service, mock(TreatmentPlanService.class)))
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    @Test
    void doctorCannotCreateOrReadBeforeConsent() throws Exception {
        appointment(doctor, AppointmentStatus.SCHEDULED);
        when(booking.isDoctorAssignedToPatient(doctor, patient)).thenReturn(true);
        when(booking.hasMedicalConsent(patient)).thenReturn(false);
        assertThatThrownBy(() -> service.create(request("H40"))).isInstanceOf(BusinessRuleException.class)
                .extracting("code").isEqualTo("CONSENT_REQUIRED");

        var api = lookupApi();
        api.perform(get("/api/consultations").param("patientId", patient.toString()))
                .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.code").value("CONSENT_REQUIRED"));
        api.perform(get("/api/consultations").param("appointmentId", visit.toString()))
                .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.code").value("CONSENT_REQUIRED"));
        verifyNoInteractions(consultations);

        var consultation = new ConsultationEntity(request("H40"), "H40");
        when(consultations.findById(consultation.getId())).thenReturn(Optional.of(consultation));
        api.perform(get("/api/consultations/{id}", consultation.getId()))
                .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.code").value("CONSENT_REQUIRED"));
        verify(booking, never()).markAppointmentCompleted(any());
    }

    @Test
    void appointmentLookupReturnsDocumentedVisitAndTakesPrecedenceOverPatientFilter() throws Exception {
        appointment(doctor, AppointmentStatus.COMPLETED);
        when(booking.isDoctorAssignedToPatient(doctor, patient)).thenReturn(true);
        var consultation = new ConsultationEntity(request("H40"), "H40");
        when(consultations.findByAppointmentIdIn(List.of(visit))).thenReturn(List.of(consultation));
        lookupApi().perform(get("/api/consultations").param("appointmentId", visit.toString())
                        .param("patientId", UUID.randomUUID().toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].consultationId").value(consultation.getId().toString()));
    }

    @Test
    void undocumentedAppointmentReturnsEmptyArray() throws Exception {
        appointment(doctor, AppointmentStatus.SCHEDULED);
        when(booking.isDoctorAssignedToPatient(doctor, patient)).thenReturn(true);
        lookupApi().perform(get("/api/consultations").param("appointmentId", visit.toString()))
                .andExpect(status().isOk()).andExpect(content().json("[]", true));
    }

    @Test
    void lookupHidesMissingAppointmentsAndUnassignedPatients() throws Exception {
        appointment(doctor, AppointmentStatus.COMPLETED);
        var api = lookupApi();
        api.perform(get("/api/consultations").param("appointmentId", UUID.randomUUID().toString()))
                .andExpect(status().isNotFound());
        api.perform(get("/api/consultations").param("appointmentId", visit.toString())).andExpect(status().isNotFound());
        api.perform(get("/api/consultations").param("patientId", patient.toString())).andExpect(status().isNotFound());
        verifyNoInteractions(consultations);
        verify(booking, never()).findAppointmentsByPatientId(any());
    }

    @Test
    void patientLookupIncludesDocumentedVisitsFromAssignedPatientsHistory() throws Exception {
        var documented = appointment(UUID.randomUUID(), AppointmentStatus.COMPLETED);
        var pending = new AppointmentSnapshotDto(UUID.randomUUID(), patient, doctor, Instant.now(), 30, AppointmentStatus.SCHEDULED);
        when(booking.isDoctorAssignedToPatient(doctor, patient)).thenReturn(true);
        when(booking.findAppointmentsByPatientId(patient)).thenReturn(List.of(pending, documented));
        var consultation = new ConsultationEntity(request("H40"), "H40");
        when(consultations.findByAppointmentIdIn(List.of(pending.appointmentId(), visit))).thenReturn(List.of(consultation));
        lookupApi().perform(get("/api/consultations").param("patientId", patient.toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].appointmentId").value(visit.toString()))
                .andExpect(jsonPath("$[0].doctorId").value(documented.doctorId().toString()));
    }

    @Test
    void missingFiltersReturnDomainError() throws Exception {
        lookupApi().perform(get("/api/consultations")).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("CONSULTATION_FILTER_REQUIRED"));
        verifyNoInteractions(booking, consultations);
    }

    @Test
    void readUsesPatientAssignmentEvenWhenADifferentDoctorDocumentedTheVisit() {
        var owner = UUID.randomUUID();
        appointment(owner, AppointmentStatus.COMPLETED);
        var consultation = new ConsultationEntity(request("H40"), "H40");
        when(consultations.findById(consultation.getId())).thenReturn(Optional.of(consultation));
        when(booking.isDoctorAssignedToPatient(doctor, patient)).thenReturn(false, true);
        assertThatThrownBy(() -> service.get(consultation.getId())).isInstanceOf(ResourceNotFoundException.class);
        var details = service.get(consultation.getId());
        assertThat(details.doctorId()).isEqualTo(owner);
        assertThat(details.patientId()).isEqualTo(patient);
    }
}
