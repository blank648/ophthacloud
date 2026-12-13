package ro.unibuc.fmi.ophthacloud.patientbooking.service;

import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.unibuc.fmi.ophthacloud.common.ResourceNotFoundException;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.entity.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.repository.*;

@Service
@Transactional(readOnly = true)
public class BookingQueries implements PatientBookingQueryService {
    private final PatientRepository patients;
    private final AppointmentRepository appointments;

    public BookingQueries(PatientRepository patients, AppointmentRepository appointments) {
        this.patients = patients;
        this.appointments = appointments;
    }

    @Override
    public Optional<UUID> findPatientIdByUserId(UUID userId) {
        return patients.findByUserId(userId).map(PatientEntity::getId);
    }

    @Override
    public boolean isDoctorAssignedToPatient(UUID doctorId, UUID patientId) {
        return appointments.existsByDoctorIdAndPatientId(doctorId, patientId);
    }

    @Override
    public boolean hasMedicalConsent(UUID patientId) {
        return patients.existsByIdAndMedicalConsentAtIsNotNull(patientId);
    }

    @Override
    public Optional<AppointmentSnapshotDto> findAppointmentById(UUID appointmentId) {
        return appointments.findById(appointmentId).map(AppointmentEntity::snapshot);
    }

    @Override
    public List<AppointmentSnapshotDto> findAppointmentsByPatientId(UUID patientId) {
        return appointments.findByPatientIdOrderByScheduledAtDescId(patientId).stream()
                .map(AppointmentEntity::snapshot).toList();
    }

    @Override
    @Transactional
    public void markAppointmentCompleted(UUID appointmentId) {
        appointments.findById(appointmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Appointment not found")).complete();
    }
}
