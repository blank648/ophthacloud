package ro.unibuc.fmi.ophthacloud.patientbooking.dto;

import java.util.UUID;
import java.time.LocalDate;
import java.util.List;

public record PatientDetails(UUID patientId, String cnp, String lastName, String firstName,
        String phone, LocalDate birthDate, String sex, List<AppointmentSummary> appointments,
        String email, boolean accountActive) {}
