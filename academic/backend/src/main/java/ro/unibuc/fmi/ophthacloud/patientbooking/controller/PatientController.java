package ro.unibuc.fmi.ophthacloud.patientbooking.controller;

import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import ro.unibuc.fmi.ophthacloud.common.api.PagedResponse;
import ro.unibuc.fmi.ophthacloud.patientbooking.dto.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.service.*;

@RestController
@RequestMapping("/api/patients")
public class PatientController {
    private final PatientRegistrationService registration;
    private final PatientSearchService search;

    public PatientController(PatientRegistrationService registration, PatientSearchService search) {
        this.registration = registration;
        this.search = search;
    }

    @PostMapping
    public ResponseEntity<CreatePatientResponse> create(@Valid @RequestBody CreatePatientRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore()).body(registration.register(request));
    }

    @PostMapping("/{id}/consent")
    public MedicalConsentResponse grantConsent(@PathVariable UUID id) {
        return registration.grantConsent(id);
    }

    @PostMapping("/{id}/account")
    public ResponseEntity<CreatePatientResponse> createAccount(@PathVariable UUID id,
            @Valid @RequestBody(required = false) CreatePatientAccountRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore())
                .body(registration.createAccount(id, request));
    }

    @PostMapping("/{id}/credentials/reset")
    public ResponseEntity<InitialCredentials> reset(@PathVariable UUID id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(registration.reset(id));
    }

    @GetMapping("/search")
    public PagedResponse<PatientSummary> search(@RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return search.search(q, page, size);
    }

    @GetMapping("/{id}")
    public PatientDetails details(@PathVariable UUID id) {
        return search.details(id);
    }
}
