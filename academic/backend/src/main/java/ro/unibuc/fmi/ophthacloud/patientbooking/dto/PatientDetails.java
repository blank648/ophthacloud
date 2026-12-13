package ro.unibuc.fmi.ophthacloud.patientbooking.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record PatientDetails(UUID patientId, String cnp, String lastName, String firstName,
        String phone, LocalDate birthDate, String sex, List<AppointmentSummary> appointments,
        String email, boolean accountActive, boolean hasAccount, boolean medicalConsentGranted, Instant medicalConsentAt,
        boolean hasCompletedConsultation) {}
