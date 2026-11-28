package ro.unibuc.fmi.ophthacloud.patientbooking.dto;

import java.util.UUID;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.AppointmentStatus;

public record CreateAppointmentResponse(UUID appointmentId, AppointmentStatus status) {}
