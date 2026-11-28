package ro.unibuc.fmi.ophthacloud.patientbooking.dto;

import java.util.UUID;
import java.time.Instant;
import jakarta.validation.constraints.*;

public record CreateAppointmentRequest(UUID patientId, @NotNull UUID doctorId, @NotNull Instant scheduledAt,
        Integer durationMin) {}
