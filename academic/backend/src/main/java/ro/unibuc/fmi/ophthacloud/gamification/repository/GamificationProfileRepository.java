package ro.unibuc.fmi.ophthacloud.gamification.repository;

import jakarta.persistence.LockModeType;
import java.util.*;
import org.springframework.data.jpa.repository.*;
import ro.unibuc.fmi.ophthacloud.gamification.entity.GamificationProfileEntity;

public interface GamificationProfileRepository extends JpaRepository<GamificationProfileEntity, UUID> {
    @Modifying
    @Query(value = "insert into gamification_profiles (patient_id) values (:patientId) on conflict (patient_id) do nothing",
            nativeQuery = true)
    void createIfMissing(UUID patientId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<GamificationProfileEntity> findLockedByPatientId(UUID patientId);
}
