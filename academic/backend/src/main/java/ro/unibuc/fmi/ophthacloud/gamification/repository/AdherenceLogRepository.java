package ro.unibuc.fmi.ophthacloud.gamification.repository;

import java.util.*;
import org.springframework.data.jpa.repository.JpaRepository;
import ro.unibuc.fmi.ophthacloud.gamification.entity.AdherenceLogEntity;

public interface AdherenceLogRepository extends JpaRepository<AdherenceLogEntity, UUID> {
    List<AdherenceLogEntity> findByPlanIdIn(Collection<UUID> planIds);
}
