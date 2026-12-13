package ro.unibuc.fmi.ophthacloud.patientbooking.service;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.*;
import org.mockito.ArgumentCaptor;
import org.hibernate.exception.ConstraintViolationException;
import org.springframework.dao.DataIntegrityViolationException;
import ro.unibuc.fmi.ophthacloud.common.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.dto.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.entity.AppointmentEntity;
import ro.unibuc.fmi.ophthacloud.patientbooking.repository.*;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class AppointmentServiceTest {
    private final UUID actor = UUID.randomUUID(), patient = UUID.randomUUID(), doctor = UUID.randomUUID();
    private final Instant start = Instant.parse("2026-12-01T10:00:00Z");
    private final AppointmentRepository appointments = mock(AppointmentRepository.class);
    private final PatientRepository patients = mock(PatientRepository.class);
    private final PatientBookingQueryService queries = mock(PatientBookingQueryService.class);
    private final UserAccountService accounts = mock(UserAccountService.class);
    private final CurrentUserProvider current = mock(CurrentUserProvider.class);
    private final AppointmentService service = new AppointmentService(appointments, patients, queries, accounts, current);

    private void prepare(UserRole role) {
        when(current.currentUser()).thenReturn(new AuthenticatedUser(actor, "user@example.test", role));
        when(queries.findPatientIdByUserId(actor)).thenReturn(Optional.of(patient));
        when(patients.existsById(patient)).thenReturn(true);
        when(accounts.isActiveDoctor(doctor)).thenReturn(true);
    }

    @ParameterizedTest
    @EnumSource(value = UserRole.class, names = {"PATIENT", "RECEPTIONIST"})
    void reservesForAuthorizedPatientAndDefaultsDuration(UserRole role) {
        prepare(role);
        UUID supplied = role == UserRole.PATIENT ? UUID.randomUUID() : patient;
        var response = service.book(new CreateAppointmentRequest(supplied, doctor, start, null));
        var captor = ArgumentCaptor.forClass(AppointmentEntity.class);
        verify(appointments).saveAndFlush(captor.capture());
        var saved = captor.getValue().snapshot();
        assertThat(saved.patientId()).isEqualTo(patient);
        assertThat(saved.durationMin()).isEqualTo(30);
        assertThat(response).isEqualTo(new CreateAppointmentResponse(saved.appointmentId(), AppointmentStatus.SCHEDULED));
    }

    @Test
    void overlappingIntervalRejectedAndAdjacentStartAccepted() {
        prepare(UserRole.RECEPTIONIST);
        var occupiedUntil = start.plusSeconds(1800);
        when(appointments.overlaps(eq(doctor), any(), any())).thenAnswer(call ->
                call.getArgument(1, Instant.class).isBefore(occupiedUntil));
        assertThatThrownBy(() -> service.book(new CreateAppointmentRequest(patient, doctor, start.plusSeconds(900), 30)))
                .isInstanceOf(ConflictException.class).extracting("code").isEqualTo("APPOINTMENT_OVERLAP");
        verify(appointments, never()).saveAndFlush(any());
        assertThat(service.book(new CreateAppointmentRequest(patient, doctor, start.plusSeconds(1800), 30)).status())
                .isEqualTo(AppointmentStatus.SCHEDULED);
    }

    @ParameterizedTest
    @ValueSource(strings = {"excl_appointments_doctor_overlap", "uk_appointments_doctor_scheduled"})
    void mapsDatabaseRaceToOverlap(String constraint) {
        prepare(UserRole.RECEPTIONIST);
        when(appointments.saveAndFlush(any())).thenThrow(new DataIntegrityViolationException("Conflict",
                new ConstraintViolationException("Conflict", null, constraint)));
        assertThatThrownBy(() -> service.book(new CreateAppointmentRequest(patient, doctor, start, 30)))
                .isInstanceOf(ConflictException.class).extracting("code").isEqualTo("APPOINTMENT_OVERLAP");
    }

    @Test
    void scheduleIncludesPatientDemographicsFromTheJoinedRow() {
        prepare(UserRole.RECEPTIONIST);
        var appointment = new AppointmentEntity(patient, doctor, start, 30);
        var row = mock(AppointmentRepository.Entry.class);
        var birthDate = LocalDate.of(1985, 5, 15);
        when(row.getAppointment()).thenReturn(appointment);
        when(row.getPatientName()).thenReturn("Demo Pacient");
        when(row.getPatientCnp()).thenReturn("1850515400018");
        when(row.getPatientPhone()).thenReturn("+40722000019");
        when(row.getPatientBirthDate()).thenReturn(birthDate);
        when(row.getPatientSex()).thenReturn("M");
        when(row.getPatientHasMedicalConsent()).thenReturn(true);
        when(appointments.schedule(null, null, null, null)).thenReturn(List.of(row));
        when(accounts.findDoctorsById(Set.of(doctor))).thenReturn(List.of(new DoctorAccountDto(doctor, "dr@test.ro", "Doctor")));
        assertThat(service.list(null, null, null, null)).containsExactly(new AppointmentSummary(
                appointment.snapshot().appointmentId(), patient, "Demo Pacient", doctor, "Doctor", start, 30,
                AppointmentStatus.SCHEDULED, "1850515400018", "+40722000019", birthDate, "M", true, false));
        verifyNoInteractions(patients);
    }

    @Test
    void rejectsInactiveOrUnknownDoctor() {
        prepare(UserRole.RECEPTIONIST);
        assertThatThrownBy(() -> service.book(new CreateAppointmentRequest(patient, UUID.randomUUID(), start, 30)))
                .isInstanceOf(ResourceNotFoundException.class);
        verifyNoInteractions(appointments);
    }
}
