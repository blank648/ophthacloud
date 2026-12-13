package ro.unibuc.fmi.ophthacloud.patientbooking.repository;

import java.time.*;
import java.util.*;
import org.springframework.data.jpa.repository.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.AppointmentStatus;
import ro.unibuc.fmi.ophthacloud.patientbooking.entity.AppointmentEntity;

public interface AppointmentRepository extends JpaRepository<AppointmentEntity, UUID> {
    boolean existsByDoctorIdAndPatientId(UUID doctorId, UUID patientId);
    boolean existsByPatientIdAndStatus(UUID patientId, AppointmentStatus status);

    List<AppointmentEntity> findByPatientIdOrderByScheduledAtDescId(UUID patientId);

    @Query(value = """
            select exists (select 1 from appointments where doctor_id = :doctorId
                and tsrange(scheduled_at, scheduled_at + duration_min * interval '1 minute', '[)')
                 && tsrange(cast(:startTime as timestamp), cast(:endTime as timestamp), '[)'))
            """, nativeQuery = true)
    boolean overlaps(UUID doctorId, Instant startTime, Instant endTime);

    @Query("""
            select a as appointment, concat(p.lastName, ' ', p.firstName) as patientName,
                   p.cnp as patientCnp, p.phone as patientPhone, p.birthDate as patientBirthDate, p.sex as patientSex,
                   (p.medicalConsentAt is not null) as patientHasMedicalConsent, (p.userId is not null) as patientHasAccount
            from AppointmentEntity a join PatientEntity p on p.id = a.patientId
            where (cast(:doctor as java.util.UUID) is null or a.doctorId = :doctor)
              and (cast(:patient as java.util.UUID) is null or a.patientId = :patient)
              and (cast(:fromTime as Instant) is null or a.scheduledAt >= :fromTime)
              and (cast(:toTime as Instant) is null or a.scheduledAt < :toTime)
            order by a.scheduledAt, a.id
            """)
    List<Entry> schedule(UUID doctor, UUID patient, Instant fromTime, Instant toTime);

    interface Entry {
        AppointmentEntity getAppointment();
        String getPatientName();
        String getPatientCnp();
        String getPatientPhone();
        LocalDate getPatientBirthDate();
        String getPatientSex();
        boolean getPatientHasMedicalConsent();
        boolean getPatientHasAccount();
    }
}
