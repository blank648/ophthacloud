package ro.unibuc.fmi.ophthacloud.clinicalamsler.controller;

import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.dto.*;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.service.ConsultationService;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.service.TreatmentPlanService;

@RestController
@RequestMapping("/api")
public class ClinicalController {
    private final ConsultationService consultations;
    private final TreatmentPlanService plans;

    public ClinicalController(ConsultationService consultations, TreatmentPlanService plans) {
        this.consultations = consultations;
        this.plans = plans;
    }

    @PostMapping("/consultations")
    @ResponseStatus(HttpStatus.CREATED)
    public CreateConsultationResponse createConsultation(@Valid @RequestBody CreateConsultationRequest request) {
        return consultations.create(request);
    }

    @GetMapping("/consultations")
    public List<ConsultationDto> consultations(@RequestParam(required = false) UUID appointmentId,
            @RequestParam(required = false) UUID patientId) {
        return consultations.list(appointmentId, patientId);
    }

    @GetMapping("/consultations/{id}")
    public ConsultationDto consultation(@PathVariable UUID id) {
        return consultations.get(id);
    }

    @PostMapping("/treatment-plans")
    @ResponseStatus(HttpStatus.CREATED)
    public CreateTreatmentPlanResponse createPlan(@Valid @RequestBody CreateTreatmentPlanRequest request) {
        return plans.create(request);
    }

    @GetMapping("/treatment-plans")
    public List<TreatmentPlanDto> plans(@RequestParam(required = false) UUID patientId,
            @RequestParam(defaultValue = "false") boolean activeOnly) {
        return plans.list(patientId, activeOnly);
    }
}
