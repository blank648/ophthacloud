package ro.unibuc.fmi.ophthacloud.patientbooking.api;

import java.util.UUID;
import java.time.Instant;

public record AppointmentSnapshotDto(UUID appointmentId, UUID patientId, UUID doctorId,
        Instant scheduledAt, int durationMin, AppointmentStatus status) {}
