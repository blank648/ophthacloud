package ro.unibuc.fmi.ophthacloud.patientbooking.service;

import java.time.Clock;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.unibuc.fmi.ophthacloud.common.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.AppointmentStatus;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.PatientBookingQueryService;
import ro.unibuc.fmi.ophthacloud.patientbooking.domain.CnpModulo11Validator;
import ro.unibuc.fmi.ophthacloud.patientbooking.dto.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.entity.PatientEntity;
import ro.unibuc.fmi.ophthacloud.patientbooking.repository.AppointmentRepository;
import ro.unibuc.fmi.ophthacloud.patientbooking.repository.PatientRepository;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.AuthenticatedUser;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.CurrentUserProvider;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.UserAccountService;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.UserRole;

@Service
@Transactional
@PreAuthorize("hasRole('RECEPTIONIST')")
public class PatientRegistrationService {
    private final CnpModulo11Validator validator = new CnpModulo11Validator();
    private final PatientRepository patients;
    private final AppointmentRepository appointments;
    private final PatientBookingQueryService queries;
    private final UserAccountService accounts;
    private final CurrentUserProvider current;
    private final Clock clock;

    public PatientRegistrationService(PatientRepository patients, AppointmentRepository appointments,
            PatientBookingQueryService queries, UserAccountService accounts, CurrentUserProvider current, Clock clock) {
        this.patients = patients;
        this.appointments = appointments;
        this.queries = queries;
        this.accounts = accounts;
        this.current = current;
        this.clock = clock;
    }

    public CreatePatientResponse register(CreatePatientRequest request) {
        if (validator.extractBirthDate(request.cnp()).filter(date -> date.equals(request.birthDate())).isEmpty()) {
            throw new BusinessRuleException("INVALID_CNP", "Invalid CNP or birth date mismatch");
        }
        if (patients.existsByCnp(request.cnp())) {
            throw duplicate();
        }
        var patient = new PatientEntity(request);
        try {
            patients.saveAndFlush(patient);
        } catch (DataIntegrityViolationException ex) {
            if (DatabaseConstraints.matches(ex, "patients_cnp_key")) {
                throw duplicate();
            }
            throw ex;
        }
        return new CreatePatientResponse(patient.getId(), null, null);
    }

    private ConflictException duplicate() {
        return new ConflictException("PATIENT_EXISTS", "Patient already exists");
    }

    @PreAuthorize("hasAnyRole('RECEPTIONIST','DOCTOR')")
    public MedicalConsentResponse grantConsent(UUID patientId) {
        var actor = current.currentUser();
        var patient = lockPatientForStaff(patientId, actor);
        patient.grantMedicalConsent(clock.instant(), actor.userId());
        return new MedicalConsentResponse(patientId, patient.hasMedicalConsent(), patient.getMedicalConsentAt());
    }

    @PreAuthorize("hasAnyRole('RECEPTIONIST','DOCTOR')")
    public CreatePatientResponse createAccount(UUID patientId, CreatePatientAccountRequest request) {
        var patient = lockPatientForStaff(patientId, current.currentUser());
        if (patient.hasAccount()) {
            throw new ConflictException("ACCOUNT_ALREADY_EXISTS", "Patient already has an active portal account");
        }
        if (!appointments.existsByPatientIdAndStatus(patientId, AppointmentStatus.COMPLETED)) {
            throw new BusinessRuleException("CONSULTATION_REQUIRED",
                    "Patient account can only be created after the first completed consultation");
        }
        var email = request != null && request.email() != null ? request.email() : patient.getContactEmail();
        if (email == null || email.isBlank()) {
            throw new BusinessRuleException("EMAIL_REQUIRED", "An email address is required to create the patient account");
        }
        var account = accounts.createPatientAccount(email);
        patient.attachAccount(account.userId());
        patients.saveAndFlush(patient);
        return new CreatePatientResponse(patientId, account.userId(),
                new InitialCredentials(account.email(), account.temporaryPassword()));
    }

    private PatientEntity lockPatientForStaff(UUID patientId, AuthenticatedUser actor) {
        if (actor.role() == UserRole.DOCTOR && !queries.isDoctorAssignedToPatient(actor.userId(), patientId)) {
            throw new ResourceNotFoundException("Patient not found");
        }
        return patients.findLockedById(patientId).orElseThrow(() -> new ResourceNotFoundException("Patient not found"));
    }

    public InitialCredentials reset(UUID patientId) {
        var patient = patients.findById(patientId).orElseThrow(() -> new ResourceNotFoundException("Patient not found"));
        if (!patient.hasAccount()) {
            throw new BusinessRuleException("ACCOUNT_NOT_CREATED", "Patient does not have a portal account yet");
        }
        var account = accounts.resetPassword(patient.getUserId());
        return new InitialCredentials(account.email(), account.temporaryPassword());
    }
}
