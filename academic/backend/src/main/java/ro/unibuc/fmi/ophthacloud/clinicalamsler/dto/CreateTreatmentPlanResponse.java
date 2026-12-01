package ro.unibuc.fmi.ophthacloud.clinicalamsler.dto;

import java.util.List;
import java.util.UUID;

public record CreateTreatmentPlanResponse(UUID planId, UUID patientId, List<String> clinicalWarnings) {}
