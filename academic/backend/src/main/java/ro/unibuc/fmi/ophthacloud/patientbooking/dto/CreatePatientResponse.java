package ro.unibuc.fmi.ophthacloud.patientbooking.dto;

import java.util.UUID;

public record CreatePatientResponse(UUID patientId, UUID userId, InitialCredentials initialCredentials) {}
