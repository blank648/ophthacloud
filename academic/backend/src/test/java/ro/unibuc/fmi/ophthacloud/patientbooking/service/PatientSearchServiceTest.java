package ro.unibuc.fmi.ophthacloud.patientbooking.service;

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
import ro.unibuc.fmi.ophthacloud.patientbooking.api.PatientBookingQueryService;
import ro.unibuc.fmi.ophthacloud.patientbooking.repository.PatientRepository;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class PatientSearchServiceTest {
    private final UUID actor = UUID.randomUUID();
    private final PatientRepository patients = mock(PatientRepository.class);
    private final AppointmentService appointments = mock(AppointmentService.class);
    private final PatientBookingQueryService queries = mock(PatientBookingQueryService.class);
    private final CurrentUserProvider current = mock(CurrentUserProvider.class);
    private final UserAccountService accounts = mock(UserAccountService.class);
    private final PatientSearchService service = new PatientSearchService(patients, appointments, queries, current, accounts);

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
    void detailsIncludeSuspendedAccount() {
        when(current.currentUser()).thenReturn(new AuthenticatedUser(actor, "staff@example.test", UserRole.RECEPTIONIST));
        var account = new UserAccountInfo(UUID.randomUUID(), "patient@example.test", false);
        var patient = new PatientEntity(account.userId(), new CreatePatientRequest(account.email(), "1850515400018",
                "Demo", "Pacient", null, LocalDate.of(1985, 5, 15), "M"));
        when(patients.findById(patient.getId())).thenReturn(Optional.of(patient));
        when(accounts.findAccountsByIds(List.of(account.userId()))).thenReturn(Map.of(account.userId(), account));
        var details = service.details(patient.getId());
        assertThat(details.email()).isEqualTo(account.email());
        assertThat(details.accountActive()).isFalse();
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
