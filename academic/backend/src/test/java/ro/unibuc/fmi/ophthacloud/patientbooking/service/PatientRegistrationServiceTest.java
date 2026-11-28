package ro.unibuc.fmi.ophthacloud.patientbooking.service;

import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DataIntegrityViolationException;
import org.hibernate.exception.ConstraintViolationException;
import ro.unibuc.fmi.ophthacloud.common.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.dto.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.entity.PatientEntity;
import ro.unibuc.fmi.ophthacloud.patientbooking.repository.PatientRepository;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class PatientRegistrationServiceTest {
    private final PatientRepository patients = mock(PatientRepository.class);
    private final UserAccountService accounts = mock(UserAccountService.class);
    private final PatientRegistrationService service = new PatientRegistrationService(patients, accounts);
    private final CreatedUserAccount account = new CreatedUserAccount(UUID.randomUUID(), "patient@example.test", "secret");
    private final CreatePatientRequest request = request("1850515400018", "1985-05-15");

    private CreatePatientRequest request(String cnp, String birthDate) {
        return new CreatePatientRequest(account.email(), cnp, "Last", "First", null, LocalDate.parse(birthDate), "M");
    }

    @Test
    void linksNewAccountAndReturnsSingleCredentialHandoff() {
        when(accounts.createPatientAccount(account.email())).thenReturn(account);
        var response = service.register(request);
        var captor = ArgumentCaptor.forClass(PatientEntity.class);
        verify(patients).saveAndFlush(captor.capture());
        var patient = captor.getValue();
        assertThat(patient.getUserId()).isEqualTo(account.userId());
        assertThat(patient.getUiFontScale()).isEqualByComparingTo("1.0");
        assertThat(patient.isHighContrast()).isFalse();
        assertThat(response).isEqualTo(new CreatePatientResponse(patient.getId(), account.userId(),
                new InitialCredentials(account.email(), account.temporaryPassword())));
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
    void propagatesEmailConflictBeforeSavingPatient() {
        when(accounts.createPatientAccount(account.email())).thenThrow(new ConflictException("PATIENT_EXISTS", "Duplicate"));
        assertDuplicate();
        verify(patients, never()).saveAndFlush(any());
    }

    @Test
    void concurrentCnpViolationAbortsRegistration() {
        when(accounts.createPatientAccount(account.email())).thenReturn(account);
        when(patients.saveAndFlush(any())).thenThrow(new DataIntegrityViolationException("Duplicate",
                new ConstraintViolationException("Duplicate", null, "patients_cnp_key")));
        assertDuplicate();
    }

    private void assertDuplicate() {
        assertThatThrownBy(() -> service.register(request)).isInstanceOf(ConflictException.class)
                .extracting("code").isEqualTo("PATIENT_EXISTS");
    }

    @Test
    void resetsOnlyAccountLinkedToExistingPatient() {
        var patient = new PatientEntity(account.userId(), request);
        when(patients.findById(patient.getId())).thenReturn(Optional.of(patient));
        when(accounts.resetPassword(account.userId())).thenReturn(account);
        assertThat(service.reset(patient.getId())).isEqualTo(new InitialCredentials(account.email(), account.temporaryPassword()));
        assertThatThrownBy(() -> service.reset(UUID.randomUUID())).isInstanceOf(ResourceNotFoundException.class);
    }
}
