package ro.unibuc.fmi.ophthacloud.clinicalamsler.service;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.api.*;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.entity.TreatmentPlanEntity;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.repository.TreatmentPlanRepository;

@Service
@Transactional(readOnly = true)
public class TreatmentPlanQueries implements TreatmentPlanQueryService {
    private final TreatmentPlanRepository plans;

    public TreatmentPlanQueries(TreatmentPlanRepository plans) {
        this.plans = plans;
    }

    @Override
    public List<TreatmentPlanSnapshotDto> findPlansForPatientInWindow(UUID patientId, LocalDate from, LocalDate to) {
        return plans.overlapping(patientId, from, to).stream().map(TreatmentPlanEntity::snapshot).toList();
    }
}
