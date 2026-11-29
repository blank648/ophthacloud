package ro.unibuc.fmi.ophthacloud.clinicalamsler.dto;

import java.math.BigDecimal;
import java.util.UUID;

public record ConsultationDto(
        UUID consultationId, UUID appointmentId, UUID patientId, UUID doctorId,
        String vaOd, String vaOs, BigDecimal iopOd, BigDecimal iopOs,
        String biomicroscopyNotes, String diagnosisIcd10) {}
