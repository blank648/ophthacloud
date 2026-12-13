package ro.unibuc.fmi.ophthacloud.patientbooking.service;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.params.provider.ValueSource;
import ro.unibuc.fmi.ophthacloud.patientbooking.dto.CreatePatientRequest;
import ro.unibuc.fmi.ophthacloud.patientbooking.entity.PatientEntity;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.data.domain.*;
import ro.unibuc.fmi.ophthacloud.common.ResourceNotFoundException;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.AppointmentStatus;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.PatientBookingQueryService;
import ro.unibuc.fmi.ophthacloud.patientbooking.repository.AppointmentRepository;
import ro.unibuc.fmi.ophthacloud.patientbooking.repository.PatientRepository;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class PatientSearchServiceTest {
    private final UUID actor = UUID.randomUUID();
    private final PatientRepository patients = mock(PatientRepository.class);
    private final AppointmentService appointments = mock(AppointmentService.class);
    private final AppointmentRepository appointmentRepository = mock(AppointmentRepository.class);
    private final PatientBookingQueryService queries = mock(PatientBookingQueryService.class);
    private final CurrentUserProvider current = mock(CurrentUserProvider.class);
    private final UserAccountService accounts = mock(UserAccountService.class);
    private final PatientSearchService service = new PatientSearchService(
            patients, appointments, appointmentRepository, queries, current, accounts);

    @ParameterizedTest
    @EnumSource(value = UserRole.class, names = {"DOCTOR", "RECEPTIONIST"})
    void appliesRoleScopeAndPageCapToDatabaseQuery(UserRole role) {
        when(current.currentUser()).thenReturn(new AuthenticatedUser(actor, "staff@example.test", role));
        UUID scope = role == UserRole.DOCTOR ? actor : null;
        when(patients.search(scope, "Ann", "%Ann%", null, PageRequest.of(1, 50))).thenReturn(Page.empty());
        var result = service.search(" Ann ", 1, 900);
        assertThat(result.size()).isEqualTo(50);
        assertThat(result.page()).isOne();
    }

    @ParameterizedTest
    @ValueSource(strings = {"0722000019", "+40 (722) 000 019", "0722-000-019"})
    void phoneVariantsUseSameDigitsAndIncludeAccountInfo(String query) {
        when(current.currentUser()).thenReturn(new AuthenticatedUser(actor, "staff@example.test", UserRole.RECEPTIONIST));
        var account = new UserAccountInfo(UUID.randomUUID(), "patient@example.test", true);
        var row = mock(PatientRepository.SearchResult.class, CALLS_REAL_METHODS);
        when(row.getUserId()).thenReturn(account.userId());
        when(row.getPhone()).thenReturn("+40722000019");
        when(patients.search(null, query, "%" + query + "%", "722000019%", PageRequest.of(0, 20)))
                .thenReturn(new PageImpl<>(List.of(row)));
        when(accounts.findAccountsByIds(List.of(account.userId()))).thenReturn(Map.of(account.userId(), account));
        assertThat(service.search(query, 0, 20).items()).singleElement().satisfies(patient -> {
            assertThat(patient.phone()).isEqualTo("+40722000019");
            assertThat(patient.email()).isEqualTo(account.email());
            assertThat(patient.accountActive()).isTrue();
        });
    }

    @Test
    void searchBatchesOnlyLinkedAccountsAndIncludesContactAndConsent() {
        when(current.currentUser()).thenReturn(new AuthenticatedUser(actor, "staff@example.test", UserRole.RECEPTIONIST));
        var account = new UserAccountInfo(UUID.randomUUID(), "portal@example.test", true);
        var linked = mock(PatientRepository.SearchResult.class, CALLS_REAL_METHODS);
        when(linked.getUserId()).thenReturn(account.userId());
        var unlinked = mock(PatientRepository.SearchResult.class, CALLS_REAL_METHODS);
        var consentAt = Instant.parse("2026-12-13T10:00:00Z");
        when(unlinked.getContactEmail()).thenReturn("contact@example.test");
        when(unlinked.getMedicalConsentAt()).thenReturn(Timestamp.from(consentAt));
        when(patients.search(null, null, null, null, PageRequest.of(0, 20)))
                .thenReturn(new PageImpl<>(List.of(linked, unlinked)));
        when(accounts.findAccountsByIds(List.of(account.userId()))).thenReturn(Map.of(account.userId(), account));

        var items = service.search(null, 0, 20).items();
        assertThat(items.getFirst().hasAccount()).isTrue();
        assertThat(items.getFirst().email()).isEqualTo(account.email());
        var patient = items.getLast();
        assertThat(patient.hasAccount()).isFalse();
        assertThat(patient.accountActive()).isFalse();
        assertThat(patient.email()).isEqualTo("contact@example.test");
        assertThat(patient.medicalConsentGranted()).isTrue();
        assertThat(patient.medicalConsentAt()).isEqualTo(consentAt);
        verify(accounts).findAccountsByIds(List.of(account.userId()));
        verifyNoMoreInteractions(accounts);
    }

    @Test
    void detailsWithoutAccountStillIncludeConsultationEligibility() {
        when(current.currentUser()).thenReturn(new AuthenticatedUser(actor, "doctor@example.test", UserRole.DOCTOR));
        var patient = new PatientEntity(new CreatePatientRequest(" Contact@Example.Test ", "1850515400018",
                "Demo", "Pacient", null, LocalDate.of(1985, 5, 15), "M"));
        var id = patient.getId();
        when(queries.isDoctorAssignedToPatient(actor, id)).thenReturn(true);
        when(patients.findById(id)).thenReturn(Optional.of(patient));
        when(appointmentRepository.existsByPatientIdAndStatus(id, AppointmentStatus.COMPLETED)).thenReturn(true);

        var details = service.details(id);
        assertThat(details.email()).isEqualTo("contact@example.test");
        assertThat(details.hasAccount()).isFalse();
        assertThat(details.hasCompletedConsultation()).isTrue();
        assertThat(details.medicalConsentGranted()).isFalse();
        verifyNoInteractions(accounts);
    }

    @Test
    void detailsIncludeSuspendedAccount() {
        when(current.currentUser()).thenReturn(new AuthenticatedUser(actor, "staff@example.test", UserRole.RECEPTIONIST));
        var account = new UserAccountInfo(UUID.randomUUID(), "patient@example.test", false);
        var patient = new PatientEntity(new CreatePatientRequest(account.email(), "1850515400018",
                "Demo", "Pacient", null, LocalDate.of(1985, 5, 15), "M"));
        patient.attachAccount(account.userId());
        when(patients.findById(patient.getId())).thenReturn(Optional.of(patient));
        when(accounts.findAccountsByIds(List.of(account.userId()))).thenReturn(Map.of(account.userId(), account));
        var details = service.details(patient.getId());
        assertThat(details.email()).isEqualTo(account.email());
        assertThat(details.accountActive()).isFalse();
        assertThat(details.hasAccount()).isTrue();
    }

    @Test
    void unassignedPatientIsHidden() {
        when(current.currentUser()).thenReturn(new AuthenticatedUser(actor, "doctor@example.test", UserRole.DOCTOR));
        var id = UUID.randomUUID();
        assertThatThrownBy(() -> service.details(id)).isInstanceOf(ResourceNotFoundException.class);
        verify(queries).isDoctorAssignedToPatient(actor, id);
        verifyNoInteractions(patients, appointments);
    }
}
