package ro.unibuc.fmi.ophthacloud.securityaudit.service;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import ro.unibuc.fmi.ophthacloud.common.ConflictException;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.*;
import ro.unibuc.fmi.ophthacloud.securityaudit.entity.UserEntity;
import ro.unibuc.fmi.ophthacloud.securityaudit.repository.UserRepository;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class UserAccountServiceTest {
    private final UserRepository users = mock(UserRepository.class);
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(4);
    private final DefaultUserAccountService service = new DefaultUserAccountService(users, encoder);

    @Test
    void normalizesEmailAndOnlyPersistsHashOfIssuedSecret() {
        var result = service.createPatientAccount(" PATIENT@example.TEST ");
        var captor = ArgumentCaptor.forClass(UserEntity.class);
        verify(users).saveAndFlush(captor.capture());
        var account = captor.getValue();
        assertThat(account.identity()).isEqualTo(new AuthenticatedUser(result.userId(), "patient@example.test", UserRole.PATIENT));
        assertThat(account.isActive()).isTrue();
        assertThat(encoder.matches(result.temporaryPassword(), account.getPasswordHash())).isTrue();
        when(users.findById(result.userId())).thenReturn(Optional.of(account));
        var reset = service.resetPassword(result.userId());
        assertThat(encoder.matches(reset.temporaryPassword(), account.getPasswordHash())).isTrue();
        assertThat(encoder.matches(result.temporaryPassword(), account.getPasswordHash())).isFalse();
    }

    @Test
    void duplicateEmailHasPatientConflictCode() {
        when(users.findByEmail("used@example.test")).thenReturn(Optional.of(mock(UserEntity.class)));
        assertThatThrownBy(() -> service.createPatientAccount("USED@example.test")).isInstanceOf(ConflictException.class)
                .extracting("code").isEqualTo("PATIENT_EXISTS");
        verify(users, never()).saveAndFlush(any());
    }

    @Test
    void indexesBothActiveAndSuspendedAccountInfoById() {
        var active = new UserAccountInfo(UUID.randomUUID(), "active@example.test", true);
        var suspended = new UserAccountInfo(UUID.randomUUID(), "suspended@example.test", false);
        var ids = List.of(active.userId(), suspended.userId());
        when(users.accountInfoByIds(ids)).thenReturn(List.of(suspended, active));
        assertThat(service.findAccountsByIds(ids)).containsExactlyInAnyOrderEntriesOf(
                Map.of(active.userId(), active, suspended.userId(), suspended));
        verify(users).accountInfoByIds(ids);
    }

    @Test
    void onlyActiveDoctorsAreListedAndEligible() {
        var doctor = mock(UserEntity.class);
        var id = UUID.randomUUID();
        when(doctor.identity()).thenReturn(new AuthenticatedUser(id, "dr.popescu@example.test", UserRole.DOCTOR));
        when(users.findByRoleAndActiveTrueOrderByEmail(UserRole.DOCTOR)).thenReturn(List.of(doctor));
        when(users.existsByIdAndRoleAndActiveTrue(id, UserRole.DOCTOR)).thenReturn(true);
        assertThat(service.findActiveDoctors()).containsExactly(new DoctorAccountDto(id, "dr.popescu@example.test", "Dr Popescu"));
        assertThat(service.isActiveDoctor(id)).isTrue();
    }
}
