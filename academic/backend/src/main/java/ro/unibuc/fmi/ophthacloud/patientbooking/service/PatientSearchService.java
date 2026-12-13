package ro.unibuc.fmi.ophthacloud.patientbooking.service;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.unibuc.fmi.ophthacloud.common.*;
import ro.unibuc.fmi.ophthacloud.common.api.PagedResponse;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.AppointmentStatus;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.PatientBookingQueryService;
import ro.unibuc.fmi.ophthacloud.patientbooking.dto.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.repository.AppointmentRepository;
import ro.unibuc.fmi.ophthacloud.patientbooking.repository.PatientRepository;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.*;

@Service
@Transactional(readOnly = true)
@PreAuthorize("hasAnyRole('RECEPTIONIST','DOCTOR')")
public class PatientSearchService {
    private final PatientRepository patients;
    private final AppointmentService appointments;
    private final AppointmentRepository appointmentRepository;
    private final PatientBookingQueryService queries;
    private final CurrentUserProvider current;
    private final UserAccountService accounts;

    public PatientSearchService(PatientRepository patients, AppointmentService appointments, AppointmentRepository appointmentRepository,
            PatientBookingQueryService queries, CurrentUserProvider current, UserAccountService accounts) {
        this.patients = patients;
        this.appointments = appointments;
        this.appointmentRepository = appointmentRepository;
        this.queries = queries;
        this.current = current;
        this.accounts = accounts;
    }

    private UUID doctorScope() {
        var user = current.currentUser();
        return user.role() == UserRole.DOCTOR ? user.userId() : null;
    }

    public PagedResponse<PatientSummary> search(String query, int page, int size) {
        if (page < 0 || size < 1) {
            throw new BusinessRuleException("INVALID_PAGE", "Page must be nonnegative and size positive");
        }
        size = Math.min(size, 50);
        String q = query == null || query.isBlank() ? null : query.trim();
        String pattern = q == null ? null : "%" + q.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
        var results = patients.search(doctorScope(), q, pattern, phonePrefix(q), PageRequest.of(page, size));
        var userIds = results.stream().map(PatientRepository.SearchResult::getUserId).filter(Objects::nonNull).toList();
        var byId = userIds.isEmpty() ? Map.<UUID, UserAccountInfo>of() : accounts.findAccountsByIds(userIds);
        var items = results.stream()
                .map(row -> row.summary(row.getUserId() == null ? null : byId.get(row.getUserId()))).toList();
        return new PagedResponse<>(items, page, size, results.getTotalElements());
    }

    private String phonePrefix(String q) {
        if (q == null) {
            return null;
        }
        var compact = q.replaceAll("[ ()-]", "");
        if (!compact.matches("[+]?[0-9]+")) {
            return null;
        }
        var digits = compact.replace("+", "");
        return digits.replaceFirst("^(40|0)(?=7)", "") + "%";
    }

    public PatientDetails details(UUID id) {
        UUID doctor = doctorScope();
        if (doctor != null && !queries.isDoctorAssignedToPatient(doctor, id)) {
            throw new ResourceNotFoundException("Patient not found");
        }
        var patient = patients.findById(id).orElseThrow(() -> new ResourceNotFoundException("Patient not found"));
        var userId = patient.getUserId();
        var account = userId == null ? null : accounts.findAccountsByIds(List.of(userId)).get(userId);
        var p = patient.summary(account);
        return new PatientDetails(id, p.cnp(), p.lastName(), p.firstName(), p.phone(), p.birthDate(), p.sex(),
                appointments.list(doctor, id, null, null), p.email(), p.accountActive(), p.hasAccount(),
                p.medicalConsentGranted(), p.medicalConsentAt(),
                appointmentRepository.existsByPatientIdAndStatus(id, AppointmentStatus.COMPLETED));
    }
}
