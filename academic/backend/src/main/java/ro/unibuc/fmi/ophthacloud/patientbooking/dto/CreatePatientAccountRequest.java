package ro.unibuc.fmi.ophthacloud.patientbooking.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Size;

public record CreatePatientAccountRequest(@Email @Size(max = 120) String email) {
    public CreatePatientAccountRequest {
        email = email == null || email.isBlank() ? null : email.trim();
    }
}
