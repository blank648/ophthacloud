package ro.unibuc.fmi.ophthacloud.patientbooking.service;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.unibuc.fmi.ophthacloud.common.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.PatientBookingQueryService;
import ro.unibuc.fmi.ophthacloud.patientbooking.dto.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.entity.AppointmentEntity;
import ro.unibuc.fmi.ophthacloud.patientbooking.repository.*;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.*;

@Service
@Transactional(readOnly = true)
public class AppointmentService {
    private final AppointmentRepository appointments;
    private final PatientRepository patients;
    private final PatientBookingQueryService queries;
    private final UserAccountService accounts;
    private final CurrentUserProvider current;

    public AppointmentService(AppointmentRepository appointments, PatientRepository patients,
            PatientBookingQueryService queries, UserAccountService accounts, CurrentUserProvider current) {
        this.appointments = appointments;
        this.patients = patients;
        this.queries = queries;
        this.accounts = accounts;
        this.current = current;
    }

    @Transactional
    @PreAuthorize("hasAnyRole('PATIENT','RECEPTIONIST')")
    public CreateAppointmentResponse book(CreateAppointmentRequest request) {
        var user = current.currentUser();
        UUID patient = user.role() == UserRole.PATIENT ? ownPatient(user) : request.patientId();
        if (patient == null || !patients.existsById(patient)) {
            throw new ResourceNotFoundException("Patient not found");
        }
        if (!accounts.isActiveDoctor(request.doctorId())) {
            throw new ResourceNotFoundException("Doctor not found");
        }
        int duration = request.durationMin() == null ? 30 : request.durationMin();
        if (duration <= 0) {
            throw new BusinessRuleException("INVALID_DURATION", "Duration must be positive");
        }
        Instant start = request.scheduledAt();
        if (appointments.overlaps(request.doctorId(), start, start.plus(duration, ChronoUnit.MINUTES))) {
            throw overlap();
        }
        var appointment = new AppointmentEntity(patient, request.doctorId(), request.scheduledAt(), duration);
        try {
            appointments.saveAndFlush(appointment);
        } catch (DataIntegrityViolationException ex) {
            if (DatabaseConstraints.matches(ex, "excl_appointments_doctor_overlap", "uk_appointments_doctor_scheduled")) {
                throw overlap();
            }
            throw ex;
        }
        var result = appointment.snapshot();
        return new CreateAppointmentResponse(result.appointmentId(), result.status());
    }

    private ConflictException overlap() {
        return new ConflictException("APPOINTMENT_OVERLAP", "Doctor already has an appointment in this interval");
    }

    private UUID ownPatient(AuthenticatedUser user) {
        return queries.findPatientIdByUserId(user.userId())
                .orElseThrow(() -> new ResourceNotFoundException("Patient not found"));
    }

    @PreAuthorize("hasAnyRole('PATIENT','DOCTOR','RECEPTIONIST')")
    public List<AppointmentSummary> list(UUID doctor, UUID patient, Instant from, Instant to) {
        var user = current.currentUser();
        if (user.role() == UserRole.PATIENT) {
            patient = ownPatient(user);
        } else if (user.role() == UserRole.DOCTOR) {
            doctor = user.userId();
        }
        var entries = appointments.schedule(doctor, patient, from, to);
        if (entries.isEmpty()) {
            return List.of();
        }
        var ids = entries.stream().map(entry -> entry.getAppointment().snapshot().doctorId()).collect(Collectors.toSet());
        var names = accounts.findDoctorsById(ids).stream().collect(Collectors.toMap(DoctorAccountDto::doctorId, DoctorAccountDto::fullName));
        return entries.stream().map(entry -> {
            var a = entry.getAppointment().snapshot();
            return new AppointmentSummary(a.appointmentId(), a.patientId(), entry.getPatientName(), a.doctorId(),
                    names.get(a.doctorId()), a.scheduledAt(), a.durationMin(), a.status(), entry.getPatientCnp(),
                    entry.getPatientPhone(), entry.getPatientBirthDate(), entry.getPatientSex(),
                    entry.getPatientHasMedicalConsent(), entry.getPatientHasAccount());
        }).toList();
    }
}
