package ro.unibuc.fmi.ophthacloud.patientbooking.dto;

import java.time.LocalDate;
import jakarta.validation.constraints.*;

public record CreatePatientRequest(@Email @Size(max = 120) String email, String cnp,
        @NotBlank @Size(max = 80) String lastName, @NotBlank @Size(max = 80) String firstName,
        @Size(max = 20) String phone, @NotNull LocalDate birthDate, @NotBlank @Size(max = 16) String sex) {
    public CreatePatientRequest {
        email = email == null || email.isBlank() ? null : email.trim();
    }
}
