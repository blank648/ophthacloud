package ro.unibuc.fmi.ophthacloud.clinicalamsler.service;

import java.time.Clock;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.api.TargetEye;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.dto.*;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.entity.TreatmentPlanEntity;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.repository.TreatmentPlanRepository;
import ro.unibuc.fmi.ophthacloud.common.*;

@Service
@Transactional(readOnly = true)
public class TreatmentPlanService {
    private final TreatmentPlanRepository plans;
    private final ClinicalAccess access;
    private final Clock clock;

    TreatmentPlanService(TreatmentPlanRepository plans, ClinicalAccess access, Clock clock) {
        this.plans = plans;
        this.access = access;
        this.clock = clock;
    }

    @Transactional
    @PreAuthorize("hasRole('DOCTOR')")
    public CreateTreatmentPlanResponse create(CreateTreatmentPlanRequest request) {
        var consultation = access.consultation(request.consultationId());
        UUID patientId = access.ownAppointment(consultation.getAppointmentId()).patientId();
        access.requireMedicalConsent(patientId);
        if (request.dropsPerDose() <= 0) {
            throw new BusinessRuleException("INVALID_DOSE", "Drops per dose must be positive");
        }
        if (request.startDate().isAfter(request.endDate())) {
            throw new BusinessRuleException("INVALID_PLAN_DATES", "End date must be on or after start date");
        }
        var hours = PlanSchedule.validate(request.scheduleHours(), request.startDate(), request.endDate(), clock.getZone());
        TreatmentPlanEntity previous = null;
        if (request.replacesPlanId() != null) {
            previous = plans.findByIdAndPatientId(request.replacesPlanId(), patientId)
                    .orElseThrow(() -> new ResourceNotFoundException("Treatment plan not found"));
            if (!previous.isActive()) {
                throw new ConflictException("PLAN_ALREADY_STOPPED", "Treatment plan is already stopped");
            }
        }
        var now = clock.instant();
        if (previous != null) {
            previous.stop(now);
        }
        var warnings = spacingWarnings(patientId, request, hours);
        var plan = new TreatmentPlanEntity(request, patientId, hours, now);
        plans.save(plan);
        return new CreateTreatmentPlanResponse(plan.getId(), patientId, warnings);
    }

    private List<String> spacingWarnings(UUID patientId, CreateTreatmentPlanRequest request, List<String> hours) {
        var times = hours.stream().map(LocalTime::parse).toList();
        var warnings = new ArrayList<String>();
        for (var plan : plans.overlapping(patientId, request.startDate(), request.endDate())) {
            if (!plan.isActive()) {
                continue;
            }
            var existing = plan.details();
            if (existing.targetEye() != request.targetEye()
                    && existing.targetEye() != TargetEye.AO && request.targetEye() != TargetEye.AO) {
                continue;
            }
            for (var hour : existing.scheduleHours()) {
                var existingTime = LocalTime.parse(hour);
                if (times.stream().anyMatch(time -> Math.abs(ChronoUnit.MINUTES.between(time, existingTime)) < 10)) {
                    warnings.add("Atenție: există un alt colir activ (%s) pe același ochi la %s. ".formatted(existing.medicationName(), hour)
                            + "Recomandare spațiere de minimum 10 minute între instilații.");
                }
            }
        }
        return List.copyOf(warnings);
    }

    @PreAuthorize("hasAnyRole('PATIENT','DOCTOR')")
    public List<TreatmentPlanDto> list(UUID patientId, boolean activeOnly) {
        UUID authorizedId = access.patientForPlanList(patientId);
        return plans.listForPatient(authorizedId, activeOnly).stream().map(TreatmentPlanEntity::details).toList();
    }
}
