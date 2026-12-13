package ro.unibuc.fmi.ophthacloud.patientbooking.service;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.hibernate.exception.ConstraintViolationException;
import ro.unibuc.fmi.ophthacloud.common.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.controller.PatientController;
import ro.unibuc.fmi.ophthacloud.patientbooking.dto.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.entity.PatientEntity;
import ro.unibuc.fmi.ophthacloud.patientbooking.repository.AppointmentRepository;
import ro.unibuc.fmi.ophthacloud.patientbooking.repository.PatientRepository;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class PatientRegistrationServiceTest {
    private final PatientRepository patients = mock(PatientRepository.class);
    private final AppointmentRepository appointments = mock(AppointmentRepository.class);
    private final PatientBookingQueryService queries = mock(PatientBookingQueryService.class);
    private final UserAccountService accounts = mock(UserAccountService.class);
    private final CurrentUserProvider current = mock(CurrentUserProvider.class);
    private final Clock clock = mock(Clock.class);
    private final UUID actor = UUID.randomUUID();
    private final PatientRegistrationService service = new PatientRegistrationService(
            patients, appointments, queries, accounts, current, clock);
    private final CreatedUserAccount account = new CreatedUserAccount(UUID.randomUUID(), "patient@example.test", "secret");
    private final CreatePatientRequest request = request("1850515400018", "1985-05-15");

    private CreatePatientRequest request(String cnp, String birthDate) {
        return new CreatePatientRequest(account.email(), cnp, "Last", "First", null, LocalDate.parse(birthDate), "M");
    }

    private MockMvc api() {
        return MockMvcBuilders.standaloneSetup(new PatientController(service, mock(PatientSearchService.class)))
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    @Test
    void registersWithoutEmailOrAccount() throws Exception {
        var response = api().perform(post("/api/patients").contentType(MediaType.APPLICATION_JSON).content("""
                {"cnp":"1850515400018","lastName":"Last","firstName":"First","birthDate":"1985-05-15","sex":"M"}
                """))
                .andExpect(status().isCreated()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.userId").isEmpty()).andExpect(jsonPath("$.initialCredentials").isEmpty());
        var captor = ArgumentCaptor.forClass(PatientEntity.class);
        verify(patients).saveAndFlush(captor.capture());
        var patient = captor.getValue();
        assertThat(patient.getUserId()).isNull();
        assertThat(patient.getContactEmail()).isNull();
        assertThat(patient.hasAccount()).isFalse();
        assertThat(patient.hasMedicalConsent()).isFalse();
        assertThat(patient.getUiFontScale()).isEqualByComparingTo("1.0");
        assertThat(patient.isHighContrast()).isFalse();
        response.andExpect(jsonPath("$.patientId").value(patient.getId().toString()));
        verifyNoInteractions(accounts);
    }

    @ParameterizedTest
    @CsvSource({"invalid,1985-05-15", "1850515400018,1986-05-15"})
    void rejectsInvalidCnpBeforeAccountCreation(String cnp, String date) {
        assertThatThrownBy(() -> service.register(request(cnp, date))).isInstanceOf(BusinessRuleException.class)
                .extracting("code").isEqualTo("INVALID_CNP");
        verifyNoInteractions(accounts, patients);
    }

    @Test
    void rejectsKnownCnp() {
        when(patients.existsByCnp(request.cnp())).thenReturn(true);
        assertDuplicate();
        verifyNoInteractions(accounts);
    }

    @Test
    void concurrentCnpViolationAbortsRegistration() {
        when(patients.saveAndFlush(any())).thenThrow(new DataIntegrityViolationException("Duplicate",
                new ConstraintViolationException("Duplicate", null, "patients_cnp_key")));
        assertDuplicate();
        verifyNoInteractions(accounts);
    }

    private void assertDuplicate() {
        assertThatThrownBy(() -> service.register(request)).isInstanceOf(ConflictException.class)
                .extracting("code").isEqualTo("PATIENT_EXISTS");
    }

    @Test
    void resetsOnlyAccountLinkedToExistingPatient() {
        var patient = new PatientEntity(request);
        patient.attachAccount(account.userId());
        when(patients.findById(patient.getId())).thenReturn(Optional.of(patient));
        when(accounts.resetPassword(account.userId())).thenReturn(account);
        assertThat(service.reset(patient.getId())).isEqualTo(new InitialCredentials(account.email(), account.temporaryPassword()));
        assertThatThrownBy(() -> service.reset(UUID.randomUUID())).isInstanceOf(ResourceNotFoundException.class);
    }

    private void signIn(UserRole role) {
        when(current.currentUser()).thenReturn(new AuthenticatedUser(actor, "staff@example.test", role));
    }

    private PatientEntity lockedPatient(CreatePatientRequest registration) {
        var patient = new PatientEntity(registration);
        when(patients.findLockedById(patient.getId())).thenReturn(Optional.of(patient));
        return patient;
    }

    @ParameterizedTest
    @EnumSource(value = UserRole.class, names = {"DOCTOR", "RECEPTIONIST"})
    void recordsConsentOnceForAuthorizedStaff(UserRole role) throws Exception {
        signIn(role);
        var patient = lockedPatient(request);
        when(queries.isDoctorAssignedToPatient(actor, patient.getId())).thenReturn(true);
        var firstGrant = Instant.parse("2026-12-13T10:00:00Z");
        when(clock.instant()).thenReturn(firstGrant, firstGrant.plusSeconds(60));
        var api = api();
        for (int attempt = 0; attempt < 2; attempt++) {
            api.perform(post("/api/patients/{id}/consent", patient.getId()))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.patientId").value(patient.getId().toString()))
                    .andExpect(jsonPath("$.medicalConsentGranted").value(true));
        }
        assertThat(patient.getMedicalConsentAt()).isEqualTo(firstGrant);
    }

    @ParameterizedTest
    @CsvSource({"consent", "account"})
    void hidesPatientFromUnassignedDoctor(String action) throws Exception {
        signIn(UserRole.DOCTOR);
        var patientId = UUID.randomUUID();
        api().perform(post("/api/patients/{id}/{action}", patientId, action)).andExpect(status().isNotFound());
        verify(queries).isDoctorAssignedToPatient(actor, patientId);
        verifyNoInteractions(patients, accounts);
    }

    @Test
    void accountRequiresCompletedVisitAndEmailThenReturnsOneCredentialHandoff() throws Exception {
        signIn(UserRole.RECEPTIONIST);
        var patient = lockedPatient(new CreatePatientRequest(" ", request.cnp(), request.lastName(), request.firstName(),
                request.phone(), request.birthDate(), request.sex()));
        var patientId = patient.getId();
        var api = api();
        api.perform(post("/api/patients/{id}/account", patientId)).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("CONSULTATION_REQUIRED"));
        when(appointments.existsByPatientIdAndStatus(patientId, AppointmentStatus.COMPLETED)).thenReturn(true);
        api.perform(post("/api/patients/{id}/account", patientId)).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("EMAIL_REQUIRED"));
        when(patients.findById(patientId)).thenReturn(Optional.of(patient));
        api.perform(post("/api/patients/{id}/credentials/reset", patientId)).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("ACCOUNT_NOT_CREATED"));
        verifyNoInteractions(accounts);

        when(accounts.createPatientAccount(account.email())).thenReturn(account);
        api.perform(post("/api/patients/{id}/account", patientId).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"  patient@example.test  \"}"))
                .andExpect(status().isCreated()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.patientId").value(patientId.toString()))
                .andExpect(jsonPath("$.userId").value(account.userId().toString()))
                .andExpect(jsonPath("$.initialCredentials.email").value(account.email()))
                .andExpect(jsonPath("$.initialCredentials.temporaryPassword").value(account.temporaryPassword()));
        api.perform(post("/api/patients/{id}/account", patientId)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ACCOUNT_ALREADY_EXISTS"));
        verify(accounts).createPatientAccount(account.email());
        verify(patients).saveAndFlush(patient);
    }

    @Test
    void assignedDoctorUsesStoredContactEmailAndPreservesItOnConflict() {
        signIn(UserRole.DOCTOR);
        var patient = lockedPatient(request);
        var patientId = patient.getId();
        when(queries.isDoctorAssignedToPatient(actor, patientId)).thenReturn(true);
        when(appointments.existsByPatientIdAndStatus(patientId, AppointmentStatus.COMPLETED)).thenReturn(true);
        when(accounts.createPatientAccount(account.email()))
                .thenThrow(new ConflictException("PATIENT_EXISTS", "Duplicate")).thenReturn(account);

        assertThatThrownBy(() -> service.createAccount(patientId, null)).isInstanceOf(ConflictException.class)
                .extracting("code").isEqualTo("PATIENT_EXISTS");
        assertThat(patient.hasAccount()).isFalse();
        assertThat(patient.getContactEmail()).isEqualTo(account.email());
        verify(patients, never()).saveAndFlush(any());

        assertThat(service.createAccount(patientId, new CreatePatientAccountRequest(" ")).userId())
                .isEqualTo(account.userId());
        assertThat(patient.getContactEmail()).isNull();
    }
}
