package ro.unibuc.fmi.ophthacloud.patientbooking.service;

import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.unibuc.fmi.ophthacloud.common.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.domain.CnpModulo11Validator;
import ro.unibuc.fmi.ophthacloud.patientbooking.dto.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.entity.PatientEntity;
import ro.unibuc.fmi.ophthacloud.patientbooking.repository.PatientRepository;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.UserAccountService;

@Service
@Transactional
@PreAuthorize("hasRole('RECEPTIONIST')")
public class PatientRegistrationService {
    private final CnpModulo11Validator validator = new CnpModulo11Validator();
    private final PatientRepository patients;
    private final UserAccountService accounts;

    public PatientRegistrationService(PatientRepository patients, UserAccountService accounts) {
        this.patients = patients;
        this.accounts = accounts;
    }

    public CreatePatientResponse register(CreatePatientRequest request) {
        if (validator.extractBirthDate(request.cnp()).filter(date -> date.equals(request.birthDate())).isEmpty()) {
            throw new BusinessRuleException("INVALID_CNP", "Invalid CNP or birth date mismatch");
        }
        if (patients.existsByCnp(request.cnp())) {
            throw duplicate();
        }
        var account = accounts.createPatientAccount(request.email());
        var patient = new PatientEntity(account.userId(), request);
        try {
            patients.saveAndFlush(patient);
        } catch (DataIntegrityViolationException ex) {
            if (DatabaseConstraints.matches(ex, "patients_cnp_key")) {
                throw duplicate();
            }
            throw ex;
        }
        return new CreatePatientResponse(patient.getId(), account.userId(),
                new InitialCredentials(account.email(), account.temporaryPassword()));
    }

    private ConflictException duplicate() {
        return new ConflictException("PATIENT_EXISTS", "Patient already exists");
    }

    public InitialCredentials reset(UUID patientId) {
        var patient = patients.findById(patientId).orElseThrow(() -> new ResourceNotFoundException("Patient not found"));
        var account = accounts.resetPassword(patient.getUserId());
        return new InitialCredentials(account.email(), account.temporaryPassword());
    }
}
