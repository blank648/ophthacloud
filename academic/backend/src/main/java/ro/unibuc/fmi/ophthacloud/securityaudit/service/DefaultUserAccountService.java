package ro.unibuc.fmi.ophthacloud.securityaudit.service;

import java.security.SecureRandom;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.unibuc.fmi.ophthacloud.common.*;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.*;
import ro.unibuc.fmi.ophthacloud.securityaudit.entity.UserEntity;
import ro.unibuc.fmi.ophthacloud.securityaudit.repository.UserRepository;

@Service
@Transactional(readOnly = true)
public class DefaultUserAccountService implements UserAccountService {
    private final UserRepository users;
    private final PasswordEncoder passwords;
    private final SecureRandom random = new SecureRandom();

    public DefaultUserAccountService(UserRepository users, PasswordEncoder passwords) {
        this.users = users;
        this.passwords = passwords;
    }

    @Override
    @Transactional
    public CreatedUserAccount createPatientAccount(String email) {
        String normalized = email.trim().toLowerCase(Locale.ROOT);
        if (users.findByEmail(normalized).isPresent()) {
            throw duplicate();
        }
        String secret = temporaryPassword();
        var account = new UserEntity(normalized, passwords.encode(secret));
        try {
            users.saveAndFlush(account);
        } catch (DataIntegrityViolationException ex) {
            if (DatabaseConstraints.matches(ex, "users_email_key")) {
                throw duplicate();
            }
            throw ex;
        }
        return new CreatedUserAccount(account.identity().userId(), normalized, secret);
    }

    private ConflictException duplicate() {
        return new ConflictException("PATIENT_EXISTS", "Patient account already exists");
    }

    private String temporaryPassword() {
        byte[] bytes = new byte[24];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    @Override
    @Transactional
    public CreatedUserAccount resetPassword(UUID userId) {
        var account = users.findById(userId)
                .filter(user -> user.identity().role() == UserRole.PATIENT)
                .orElseThrow(() -> new ResourceNotFoundException("Patient account not found"));
        String secret = temporaryPassword();
        account.changePassword(passwords.encode(secret));
        return new CreatedUserAccount(userId, account.identity().email(), secret);
    }

    @Override
    public List<DoctorAccountDto> findActiveDoctors() {
        return users.findByRoleAndActiveTrueOrderByEmail(UserRole.DOCTOR).stream().map(this::doctor).toList();
    }

    @Override
    public List<DoctorAccountDto> findDoctorsById(Collection<UUID> ids) {
        return users.findByRoleAndIdIn(UserRole.DOCTOR, ids).stream().map(this::doctor).toList();
    }

    @Override
    public Map<UUID, UserAccountInfo> findAccountsByIds(Collection<UUID> userIds) {
        if (userIds.isEmpty()) {
            return Map.of();
        }
        return users.accountInfoByIds(userIds).stream()
                .collect(Collectors.toMap(UserAccountInfo::userId, Function.identity()));
    }

    private DoctorAccountDto doctor(UserEntity account) {
        var user = account.identity();
        String localPart = user.email().split("@", 2)[0];
        String name = String.join(" ", Arrays.stream(localPart.split("[._-]+"))
                .filter(word -> !word.isEmpty())
                .map(word -> Character.toUpperCase(word.charAt(0)) + word.substring(1)).toList());
        return new DoctorAccountDto(user.userId(), user.email(), name.isEmpty() ? user.email() : name);
    }

    @Override
    public boolean isActiveDoctor(UUID doctorId) {
        return users.existsByIdAndRoleAndActiveTrue(doctorId, UserRole.DOCTOR);
    }
}
