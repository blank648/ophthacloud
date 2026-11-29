package ro.unibuc.fmi.ophthacloud.clinicalamsler.repository;

import jakarta.persistence.LockModeType;
import java.time.LocalDate;
import java.util.*;
import org.springframework.data.jpa.repository.*;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.entity.TreatmentPlanEntity;

public interface TreatmentPlanRepository extends JpaRepository<TreatmentPlanEntity, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<TreatmentPlanEntity> findByIdAndPatientId(UUID id, UUID patientId);

    @Query("""
            select p from TreatmentPlanEntity p
            where p.patientId = :patientId and (:activeOnly = false or p.active = true)
            order by p.activatedAt, p.id
            """)
    List<TreatmentPlanEntity> listForPatient(UUID patientId, boolean activeOnly);

    @Query("""
            select p from TreatmentPlanEntity p
            where p.patientId = :patientId and p.startDate <= :to and p.endDate >= :from
            order by p.activatedAt, p.id
            """)
    List<TreatmentPlanEntity> overlapping(UUID patientId, LocalDate from, LocalDate to);
}
