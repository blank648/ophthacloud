package ro.unibuc.fmi.ophthacloud.clinicalamsler.dto;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.UUID;

public record CreateConsultationRequest(
        @NotNull UUID appointmentId,
        @NotBlank @Size(max = 16) String vaOd,
        @NotBlank @Size(max = 16) String vaOs,
        @NotNull @PositiveOrZero @Digits(integer = 3, fraction = 1) BigDecimal iopOd,
        @NotNull @PositiveOrZero @Digits(integer = 3, fraction = 1) BigDecimal iopOs,
        String biomicroscopyNotes,
        String diagnosisIcd10) {}
