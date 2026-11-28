package ro.unibuc.fmi.ophthacloud.patientbooking.service;

import java.util.UUID;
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
    private final PatientSearchService service = new PatientSearchService(patients, appointments, queries, current);

    @ParameterizedTest
    @EnumSource(value = UserRole.class, names = {"DOCTOR", "RECEPTIONIST"})
    void appliesRoleScopeAndPageCapToDatabaseQuery(UserRole role) {
        when(current.currentUser()).thenReturn(new AuthenticatedUser(actor, "staff@example.test", role));
        UUID scope = role == UserRole.DOCTOR ? actor : null;
        when(patients.search(scope, "Ann", "%Ann%", PageRequest.of(1, 50))).thenReturn(Page.empty());
        var result = service.search(" Ann ", 1, 900);
        assertThat(result.size()).isEqualTo(50);
        assertThat(result.page()).isOne();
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
