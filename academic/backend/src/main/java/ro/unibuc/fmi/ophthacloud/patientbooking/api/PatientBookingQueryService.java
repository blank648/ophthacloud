package ro.unibuc.fmi.ophthacloud.patientbooking.api;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PatientBookingQueryService {
    Optional<UUID> findPatientIdByUserId(UUID userId);
    boolean isDoctorAssignedToPatient(UUID doctorId, UUID patientId);
    boolean hasMedicalConsent(UUID patientId);
    Optional<AppointmentSnapshotDto> findAppointmentById(UUID appointmentId);
    List<AppointmentSnapshotDto> findAppointmentsByPatientId(UUID patientId);
    void markAppointmentCompleted(UUID appointmentId);
}
