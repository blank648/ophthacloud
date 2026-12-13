package ro.unibuc.fmi.ophthacloud.clinicalamsler.service;

import java.util.UUID;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;
import ro.unibuc.fmi.ophthacloud.common.BusinessRuleException;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.entity.ConsultationEntity;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.repository.ConsultationRepository;
import ro.unibuc.fmi.ophthacloud.common.ResourceNotFoundException;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.*;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.CurrentUserProvider;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.UserRole;

@Component
class ClinicalAccess {
    private final ConsultationRepository consultations;
    private final PatientBookingQueryService booking;
    private final CurrentUserProvider current;

    ClinicalAccess(ConsultationRepository consultations, PatientBookingQueryService booking, CurrentUserProvider current) {
        this.consultations = consultations;
        this.booking = booking;
        this.current = current;
    }

    ConsultationEntity consultation(UUID id) {
        return consultations.findById(id).orElseThrow(() -> new ResourceNotFoundException("Consultation not found"));
    }

    AppointmentSnapshotDto appointment(UUID id) {
        return booking.findAppointmentById(id).orElseThrow(() -> new ResourceNotFoundException("Appointment not found"));
    }

    AppointmentSnapshotDto ownAppointment(UUID id) {
        var appointment = appointment(id);
        if (!appointment.doctorId().equals(current.currentUser().userId())) {
            throw new AccessDeniedException("Only the scheduled doctor can document this appointment");
        }
        return appointment;
    }

    void requireAssignment(UUID patientId) {
        if (!booking.isDoctorAssignedToPatient(current.currentUser().userId(), patientId)) {
            throw new ResourceNotFoundException("Patient not found");
        }
    }

    void requireMedicalConsent(UUID patientId) {
        if (!booking.hasMedicalConsent(patientId)) {
            throw new BusinessRuleException("CONSENT_REQUIRED", "Medical data access consent is required");
        }
    }

    UUID patientForPlanList(UUID requestedId) {
        var user = current.currentUser();
        if (user.role() == UserRole.PATIENT) {
            return booking.findPatientIdByUserId(user.userId())
                    .orElseThrow(() -> new ResourceNotFoundException("Patient not found"));
        }
        if (requestedId == null) {
            throw new BusinessRuleException("PATIENT_ID_REQUIRED", "Provide a patient ID");
        }
        requireAssignment(requestedId);
        requireMedicalConsent(requestedId);
        return requestedId;
    }
}
