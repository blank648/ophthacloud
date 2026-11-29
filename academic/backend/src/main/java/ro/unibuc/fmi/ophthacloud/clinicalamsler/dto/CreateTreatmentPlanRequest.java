package ro.unibuc.fmi.ophthacloud.clinicalamsler.dto;

import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.api.TargetEye;

public record CreateTreatmentPlanRequest(
        @NotNull UUID consultationId,
        @NotBlank @Size(max = 120) String medicationName,
        @NotNull TargetEye targetEye,
        @NotNull Integer dropsPerDose,
        List<String> scheduleHours,
        @NotNull LocalDate startDate,
        @NotNull LocalDate endDate,
        UUID replacesPlanId) {}
