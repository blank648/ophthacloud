package ro.unibuc.fmi.ophthacloud.patientbooking.service;

import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.unibuc.fmi.ophthacloud.common.*;
import ro.unibuc.fmi.ophthacloud.common.api.PagedResponse;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.PatientBookingQueryService;
import ro.unibuc.fmi.ophthacloud.patientbooking.dto.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.repository.PatientRepository;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.*;

@Service
@Transactional(readOnly = true)
@PreAuthorize("hasAnyRole('RECEPTIONIST','DOCTOR')")
public class PatientSearchService {
    private final PatientRepository patients;
    private final AppointmentService appointments;
    private final PatientBookingQueryService queries;
    private final CurrentUserProvider current;

    public PatientSearchService(PatientRepository patients, AppointmentService appointments,
            PatientBookingQueryService queries, CurrentUserProvider current) {
        this.patients = patients;
        this.appointments = appointments;
        this.queries = queries;
        this.current = current;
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
        var results = patients.search(doctorScope(), q, pattern, PageRequest.of(page, size));
        return new PagedResponse<>(results.map(PatientRepository.SearchResult::summary).getContent(), page, size, results.getTotalElements());
    }

    public PatientDetails details(UUID id) {
        UUID doctor = doctorScope();
        if (doctor != null && !queries.isDoctorAssignedToPatient(doctor, id)) {
            throw new ResourceNotFoundException("Patient not found");
        }
        var p = patients.findById(id).orElseThrow(() -> new ResourceNotFoundException("Patient not found")).summary();
        return new PatientDetails(id, p.cnp(), p.lastName(), p.firstName(), p.phone(), p.birthDate(), p.sex(),
                appointments.list(doctor, id, null, null));
    }
}
