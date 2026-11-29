package ro.unibuc.fmi.ophthacloud.clinicalamsler.repository;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.entity.ConsultationEntity;

public interface ConsultationRepository extends JpaRepository<ConsultationEntity, UUID> {
    boolean existsByAppointmentId(UUID appointmentId);
}
