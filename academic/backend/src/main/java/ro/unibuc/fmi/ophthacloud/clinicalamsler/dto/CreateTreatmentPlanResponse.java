package ro.unibuc.fmi.ophthacloud.clinicalamsler.dto;

import java.util.UUID;

public record CreateTreatmentPlanResponse(UUID planId, UUID patientId) {}
