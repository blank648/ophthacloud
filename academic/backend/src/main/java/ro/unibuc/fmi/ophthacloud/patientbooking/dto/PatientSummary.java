package ro.unibuc.fmi.ophthacloud.patientbooking.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record PatientSummary(UUID patientId, String cnp, String lastName, String firstName,
        String phone, LocalDate birthDate, String sex, String email, boolean accountActive, boolean hasAccount,
        boolean medicalConsentGranted, Instant medicalConsentAt) {}
