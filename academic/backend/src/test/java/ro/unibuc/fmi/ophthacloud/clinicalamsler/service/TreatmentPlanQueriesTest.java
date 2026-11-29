package ro.unibuc.fmi.ophthacloud.clinicalamsler.service;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.api.TargetEye;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.dto.CreateTreatmentPlanRequest;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.entity.TreatmentPlanEntity;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.repository.TreatmentPlanRepository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class TreatmentPlanQueriesTest {
    @Test
    void returnsBothHistoricalAndActiveSnapshotsInRepositoryOrder() {
        var plans = mock(TreatmentPlanRepository.class);
        var patient = UUID.randomUUID();
        var from = LocalDate.of(2026, 11, 29);
        var to = from.plusDays(7);
        var hours = List.of("10:00");
        var ended = new CreateTreatmentPlanRequest(UUID.randomUUID(), "Timolol", TargetEye.AO, 1, hours,
                from.minusDays(2), from, null);
        var starts = new CreateTreatmentPlanRequest(ended.consultationId(), "Timolol", TargetEye.OS, 2, hours,
                to, to.plusDays(2), null);
        var old = new TreatmentPlanEntity(ended, patient, hours, Instant.EPOCH);
        var active = new TreatmentPlanEntity(starts, patient, hours, Instant.EPOCH.plusSeconds(60));
        old.stop(active.details().activatedAt());
        when(plans.overlapping(patient, from, to)).thenReturn(List.of(old, active));

        assertThat(new TreatmentPlanQueries(plans).findPlansForPatientInWindow(patient, from, to))
                .containsExactly(old.snapshot(), active.snapshot());
    }
}
