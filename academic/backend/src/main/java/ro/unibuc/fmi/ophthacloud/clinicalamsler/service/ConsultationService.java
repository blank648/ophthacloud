package ro.unibuc.fmi.ophthacloud.clinicalamsler.service;

import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.dto.*;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.entity.ConsultationEntity;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.repository.ConsultationRepository;
import ro.unibuc.fmi.ophthacloud.common.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.*;

@Service
@PreAuthorize("hasRole('DOCTOR')")
@Transactional(readOnly = true)
public class ConsultationService {
    private static final Pattern ICD10 = Pattern.compile("[A-Z][0-9]{2}(\\.[0-9A-Z]{1,4})?");

    private final ConsultationRepository consultations;
    private final ClinicalAccess access;
    private final PatientBookingQueryService booking;

    ConsultationService(ConsultationRepository consultations, ClinicalAccess access, PatientBookingQueryService booking) {
        this.consultations = consultations;
        this.access = access;
        this.booking = booking;
    }

    @Transactional
    public CreateConsultationResponse create(CreateConsultationRequest request) {
        var appointment = access.ownAppointment(request.appointmentId());
        access.requireMedicalConsent(appointment.patientId());
        if (appointment.status() == AppointmentStatus.NO_SHOW) {
            throw new BusinessRuleException("APPOINTMENT_NOT_DOCUMENTABLE", "Cannot document a missed appointment");
        }
        String code = request.diagnosisIcd10() == null ? "" : request.diagnosisIcd10().strip().toUpperCase(Locale.ROOT);
        if (!ICD10.matcher(code).matches()) {
            throw new BusinessRuleException("INVALID_ICD10", "Invalid ICD-10 diagnosis code");
        }
        if (consultations.existsByAppointmentId(appointment.appointmentId())) {
            throw duplicateConsultation();
        }
        var consultation = new ConsultationEntity(request, code);
        try {
            consultations.saveAndFlush(consultation);
        } catch (DataIntegrityViolationException ex) {
            if (DatabaseConstraints.matches(ex, "consultations_appointment_id_key")) {
                throw duplicateConsultation();
            }
            throw ex;
        }
        booking.markAppointmentCompleted(appointment.appointmentId());
        return new CreateConsultationResponse(consultation.getId());
    }

    public List<ConsultationDto> list(UUID appointmentId, UUID patientId) {
        List<AppointmentSnapshotDto> appointments;
        if (appointmentId != null) {
            var appointment = access.appointment(appointmentId);
            access.requireAssignment(appointment.patientId());
            access.requireMedicalConsent(appointment.patientId());
            appointments = List.of(appointment);
        } else {
            if (patientId == null) {
                throw new BusinessRuleException("CONSULTATION_FILTER_REQUIRED", "Provide an appointment or patient ID");
            }
            access.requireAssignment(patientId);
            access.requireMedicalConsent(patientId);
            appointments = booking.findAppointmentsByPatientId(patientId);
        }
        if (appointments.isEmpty()) {
            return List.of();
        }
        var ids = appointments.stream().map(AppointmentSnapshotDto::appointmentId).toList();
        var byAppointment = consultations.findByAppointmentIdIn(ids).stream()
                .collect(Collectors.toMap(ConsultationEntity::getAppointmentId, Function.identity()));
        return appointments.stream().filter(a -> byAppointment.containsKey(a.appointmentId()))
                .map(a -> byAppointment.get(a.appointmentId()).details(a)).toList();
    }

    public ConsultationDto get(UUID id) {
        var consultation = access.consultation(id);
        var appointment = access.appointment(consultation.getAppointmentId());
        access.requireAssignment(appointment.patientId());
        access.requireMedicalConsent(appointment.patientId());
        return consultation.details(appointment);
    }

    private ConflictException duplicateConsultation() {
        return new ConflictException("CONSULTATION_EXISTS", "Appointment already has a consultation");
    }
}
