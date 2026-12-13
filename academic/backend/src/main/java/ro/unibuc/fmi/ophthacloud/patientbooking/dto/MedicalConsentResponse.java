package ro.unibuc.fmi.ophthacloud.patientbooking.dto;

import java.time.Instant;
import java.util.UUID;

public record MedicalConsentResponse(UUID patientId, boolean medicalConsentGranted, Instant medicalConsentAt) {}
