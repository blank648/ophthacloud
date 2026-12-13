package ro.unibuc.fmi.ophthacloud.gamification.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.api.*;
import ro.unibuc.fmi.ophthacloud.common.*;
import ro.unibuc.fmi.ophthacloud.common.api.PagedResponse;
import ro.unibuc.fmi.ophthacloud.gamification.domain.AdherenceStatus;
import ro.unibuc.fmi.ophthacloud.gamification.dto.*;
import ro.unibuc.fmi.ophthacloud.gamification.entity.*;
import ro.unibuc.fmi.ophthacloud.gamification.repository.*;
import ro.unibuc.fmi.ophthacloud.gamification.service.DoseHistory.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.PatientBookingQueryService;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.CurrentUserProvider;

@Service
@Transactional(readOnly = true)
public class AdherenceService {
    static final Duration ON_TIME_WINDOW = Duration.ofMinutes(120);
    static final int ON_TIME_POINTS = 10;
    static final int LATE_POINTS = 5;
    // Matches the clinic_settings default from V7 until securityaudit exposes the clinic's switch.
    private static final boolean REWARDS_SWITCH_ENABLED = true;

    private final TreatmentPlanQueryService plans;
    private final AdherenceLogRepository logs;
    private final GamificationProfileRepository profiles;
    private final PatientBookingQueryService booking;
    private final CurrentUserProvider current;
    private final Clock clock;

    public AdherenceService(TreatmentPlanQueryService plans, AdherenceLogRepository logs,
            GamificationProfileRepository profiles, PatientBookingQueryService booking,
            CurrentUserProvider current, Clock clock) {
        this.plans = plans;
        this.logs = logs;
        this.profiles = profiles;
        this.booking = booking;
        this.current = current;
        this.clock = clock;
    }

    @PreAuthorize("hasRole('PATIENT')")
    public TodayAdherenceResponse today() {
        var patientId = ownPatient();
        var today = LocalDate.now(clock);
        var plansToDate = plansUntil(patientId, today);
        var history = DoseHistory.of(plansToDate, logsOf(plansToDate), today, clock.getZone());
        var doses = history.dosesToday();
        var next = doses.stream().filter(dose -> !dose.confirmed()).findFirst().map(this::nextDose).orElse(null);
        int confirmed = confirmedCount(doses);
        int points = profiles.findById(patientId).map(GamificationProfileEntity::getTotalPoints).orElse(0);
        return new TodayAdherenceResponse(today, next, doses.stream().map(this::scheduledDose).toList(), confirmed,
                doses.size(), progress(confirmed, doses.size()), history.streak().current(), points, REWARDS_SWITCH_ENABLED);
    }

    @Transactional
    @PreAuthorize("hasRole('PATIENT')")
    public ConfirmDoseResponse confirm(ConfirmDoseRequest request) {
        var patientId = ownPatient();
        // The profile row serializes confirmations, so a double click sees the first one's result.
        profiles.createIfMissing(patientId);
        var profile = profiles.findLockedByPatientId(patientId)
                .orElseThrow(() -> new ResourceNotFoundException("Patient not found"));
        // PostgreSQL keeps microseconds; a retry must return exactly the same timestamp.
        var now = clock.instant().truncatedTo(ChronoUnit.MICROS);
        var today = now.atZone(clock.getZone()).toLocalDate();
        if (!request.scheduledFor().isBefore(today.plusDays(1).atStartOfDay(clock.getZone()).toInstant())) {
            throw windowClosed();
        }
        var plansToDate = plansUntil(patientId, today);
        if (plansToDate.stream().noneMatch(plan -> plan.planId().equals(request.planId()))) {
            throw new ResourceNotFoundException("Treatment plan not found");
        }
        var key = new DoseKey(request.planId(), request.scheduledFor());
        var entries = new ArrayList<>(logsOf(plansToDate));
        var existing = entries.stream()
                .filter(log -> key.equals(new DoseKey(log.getPlanId(), log.getScheduledFor()))).findFirst();
        if (existing.isPresent() && existing.get().getConfirmedAt() != null) {
            return response(existing.get(), DoseHistory.of(plansToDate, entries, today, clock.getZone()), profile);
        }

        var status = classify(key, DoseHistory.of(plansToDate, entries, today, clock.getZone()), now);
        var log = existing.orElseGet(() -> {
            var created = new AdherenceLogEntity(null, key.planId(), key.scheduledFor(), null, status);
            entries.add(created);
            return created;
        });
        log.setStatus(status);
        log.setConfirmedAt(now);
        logs.save(log);

        var history = DoseHistory.of(plansToDate, entries, today, clock.getZone());
        var streak = history.streak();
        profile.setTotalPoints(profile.getTotalPoints()
                + (status == AdherenceStatus.CONFIRMED_ON_TIME ? ON_TIME_POINTS : LATE_POINTS));
        profile.setCurrentStreak(streak.current());
        profile.setBestStreak(Math.max(profile.getBestStreak(), streak.best()));
        profile.setLastCompletedDate(streak.lastCompletedDate());
        return response(log, history, profile);
    }

    @PreAuthorize("hasRole('DOCTOR')")
    public AdherenceSummaryResponse summary(UUID patientId, LocalDate from, LocalDate to, int page, int size) {
        if (!booking.isDoctorAssignedToPatient(current.currentUser().userId(), patientId)) {
            throw new ResourceNotFoundException("Patient not found");
        }
        if (!booking.hasMedicalConsent(patientId)) {
            throw new BusinessRuleException("CONSENT_REQUIRED", "Medical data access consent is required");
        }
        if (from.isAfter(to)) {
            throw new BusinessRuleException("INVALID_DATE_RANGE", "End date must be on or after start date");
        }
        if (page < 0 || size < 1) {
            throw new BusinessRuleException("INVALID_PAGE", "Page must be nonnegative and size positive");
        }
        size = Math.min(size, 50);
        var now = clock.instant();
        var today = now.atZone(clock.getZone()).toLocalDate();
        var plansToDate = plansUntil(patientId, today);
        // Future doses count only once confirmed, so an early confirmation never exceeds the denominator.
        var evaluated = DoseHistory.of(plansToDate, logsOf(plansToDate), today, clock.getZone()).doses().stream()
                .filter(dose -> !dose.date().isBefore(from) && !dose.date().isAfter(to))
                .filter(dose -> dose.confirmed() || !dose.scheduledFor().isAfter(now))
                .toList();
        int onTime = count(evaluated, AdherenceStatus.CONFIRMED_ON_TIME);
        int late = count(evaluated, AdherenceStatus.CONFIRMED_LATE);
        var percent = evaluated.isEmpty() ? null : BigDecimal.valueOf(100L * (onTime + late))
                .divide(BigDecimal.valueOf(evaluated.size()), 1, RoundingMode.HALF_UP);
        var items = evaluated.reversed().stream().skip((long) page * size).limit(size).map(this::historyItem).toList();
        return new AdherenceSummaryResponse(from, to, evaluated.size(), onTime, late,
                count(evaluated, AdherenceStatus.MISSED), count(evaluated, AdherenceStatus.PENDING), percent,
                new PagedResponse<>(items, page, size, evaluated.size()));
    }

    private AdherenceStatus classify(DoseKey key, DoseHistory history, Instant now) {
        if (history.dosesToday().stream().noneMatch(dose -> dose.matches(key))
                || now.isBefore(key.scheduledFor().minus(ON_TIME_WINDOW))) {
            throw windowClosed();
        }
        return now.isAfter(key.scheduledFor().plus(ON_TIME_WINDOW))
                ? AdherenceStatus.CONFIRMED_LATE : AdherenceStatus.CONFIRMED_ON_TIME;
    }

    private BusinessRuleException windowClosed() {
        return new BusinessRuleException("DOSE_WINDOW_CLOSED", "This dose cannot be confirmed at this time");
    }

    private UUID ownPatient() {
        return booking.findPatientIdByUserId(current.currentUser().userId())
                .orElseThrow(() -> new ResourceNotFoundException("Patient not found"));
    }

    private List<TreatmentPlanSnapshotDto> plansUntil(UUID patientId, LocalDate today) {
        return plans.findPlansForPatientInWindow(patientId, LocalDate.EPOCH, today);
    }

    private List<AdherenceLogEntity> logsOf(List<TreatmentPlanSnapshotDto> plans) {
        return logs.findByPlanIdIn(plans.stream().map(TreatmentPlanSnapshotDto::planId).toList());
    }

    private ConfirmDoseResponse response(AdherenceLogEntity log, DoseHistory history, GamificationProfileEntity profile) {
        var doses = history.dosesToday();
        int confirmed = confirmedCount(doses);
        return new ConfirmDoseResponse(log.getStatus(), log.getConfirmedAt(), confirmed, doses.size(),
                progress(confirmed, doses.size()), history.streak().current(), profile.getForgivenessShields(),
                profile.getTotalPoints(), REWARDS_SWITCH_ENABLED);
    }

    private int confirmedCount(List<Dose> doses) {
        return (int) doses.stream().filter(Dose::confirmed).count();
    }

    private int count(List<Dose> doses, AdherenceStatus status) {
        return (int) doses.stream().filter(dose -> dose.status() == status).count();
    }

    private int progress(int confirmed, int expected) {
        return expected == 0 ? 0 : Math.round(100f * confirmed / expected);
    }

    private NextDoseDto nextDose(Dose dose) {
        var plan = dose.plan();
        return new NextDoseDto(plan.planId(), plan.medicationName(), plan.targetEye(), plan.dropsPerDose(),
                dose.scheduledFor(), dose.localTime());
    }

    private ScheduledDoseDto scheduledDose(Dose dose) {
        var plan = dose.plan();
        return new ScheduledDoseDto(plan.planId(), plan.medicationName(), plan.targetEye(), plan.dropsPerDose(),
                dose.scheduledFor(), dose.localTime(), dose.status(), dose.confirmedAt());
    }

    private AdherenceHistoryItemDto historyItem(Dose dose) {
        return new AdherenceHistoryItemDto(dose.plan().planId(), dose.plan().medicationName(), dose.scheduledFor(),
                dose.confirmedAt(), dose.status());
    }
}
