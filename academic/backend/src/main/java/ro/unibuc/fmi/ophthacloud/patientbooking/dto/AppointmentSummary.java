package ro.unibuc.fmi.ophthacloud.patientbooking.dto;

import java.util.UUID;
import java.time.Instant;
import java.time.LocalDate;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.AppointmentStatus;

public record AppointmentSummary(UUID appointmentId, UUID patientId, String patientName, UUID doctorId,
        String doctorName, Instant scheduledAt, int durationMin, AppointmentStatus status,
        String patientCnp, String patientPhone, LocalDate patientBirthDate, String patientSex,
        boolean patientHasMedicalConsent, boolean patientHasAccount) {}
