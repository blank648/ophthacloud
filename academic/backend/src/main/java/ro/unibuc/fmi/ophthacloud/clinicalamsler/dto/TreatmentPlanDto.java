package ro.unibuc.fmi.ophthacloud.clinicalamsler.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.api.TargetEye;

public record TreatmentPlanDto(
        UUID planId, UUID consultationId, UUID patientId, String medicationName,
        TargetEye targetEye, int dropsPerDose, List<String> scheduleHours, LocalDate startDate,
        LocalDate endDate, Instant activatedAt, Instant stoppedAt, boolean active) {}
