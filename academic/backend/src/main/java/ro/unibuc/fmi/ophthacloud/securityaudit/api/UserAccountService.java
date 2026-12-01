package ro.unibuc.fmi.ophthacloud.securityaudit.api;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public interface UserAccountService {
    CreatedUserAccount createPatientAccount(String email);
    CreatedUserAccount resetPassword(UUID userId);
    List<DoctorAccountDto> findActiveDoctors();
    List<DoctorAccountDto> findDoctorsById(Collection<UUID> ids);
    Map<UUID, UserAccountInfo> findAccountsByIds(Collection<UUID> userIds);
    boolean isActiveDoctor(UUID doctorId);
}
