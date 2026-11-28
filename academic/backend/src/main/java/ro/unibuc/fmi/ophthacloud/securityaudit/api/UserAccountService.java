package ro.unibuc.fmi.ophthacloud.securityaudit.api;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface UserAccountService {
    CreatedUserAccount createPatientAccount(String email);
    CreatedUserAccount resetPassword(UUID userId);
    List<DoctorAccountDto> findActiveDoctors();
    List<DoctorAccountDto> findDoctorsById(Collection<UUID> ids);
    boolean isActiveDoctor(UUID doctorId);
}
