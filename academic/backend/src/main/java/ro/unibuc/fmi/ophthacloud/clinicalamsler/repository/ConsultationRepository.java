package ro.unibuc.fmi.ophthacloud.clinicalamsler.repository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.entity.ConsultationEntity;

public interface ConsultationRepository extends JpaRepository<ConsultationEntity, UUID> {
    List<ConsultationEntity> findByAppointmentIdIn(Collection<UUID> appointmentIds);
    boolean existsByAppointmentId(UUID appointmentId);
}
