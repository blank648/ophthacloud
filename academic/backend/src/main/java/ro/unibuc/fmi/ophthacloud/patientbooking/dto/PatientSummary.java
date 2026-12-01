package ro.unibuc.fmi.ophthacloud.patientbooking.dto;

import java.util.UUID;
import java.time.LocalDate;

public record PatientSummary(UUID patientId, String cnp, String lastName, String firstName,
        String phone, LocalDate birthDate, String sex, String email, boolean accountActive) {}
