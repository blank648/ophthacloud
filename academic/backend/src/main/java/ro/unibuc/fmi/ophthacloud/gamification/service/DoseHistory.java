package ro.unibuc.fmi.ophthacloud.gamification.service;

import java.time.*;
import java.util.*;
import java.util.stream.Collectors;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.api.TreatmentPlanSnapshotDto;
import ro.unibuc.fmi.ophthacloud.gamification.domain.AdherenceStatus;
import ro.unibuc.fmi.ophthacloud.gamification.entity.AdherenceLogEntity;

/** Doses expected from the prescriptions up to today, overlaid with the patient's confirmations. */
record DoseHistory(LocalDate today, List<Dose> doses) {

    record DoseKey(UUID planId, Instant scheduledFor) {}

    record Streak(int current, int best, LocalDate lastCompletedDate) {}

    record Dose(TreatmentPlanSnapshotDto plan, LocalDate date, Instant scheduledFor, String localTime,
            AdherenceStatus status, Instant confirmedAt) {
        boolean confirmed() {
            return confirmedAt != null;
        }

        boolean matches(DoseKey key) {
            return plan.planId().equals(key.planId()) && scheduledFor.equals(key.scheduledFor());
        }
    }

    static DoseHistory of(List<TreatmentPlanSnapshotDto> plans, Collection<AdherenceLogEntity> logs,
            LocalDate today, ZoneId zone) {
        var confirmations = logs.stream().filter(log -> log.getConfirmedAt() != null)
                .collect(Collectors.toMap(log -> new DoseKey(log.getPlanId(), log.getScheduledFor()), log -> log));
        var doses = new ArrayList<Dose>();
        for (var plan : plans) {
            // Nothing is due before activation, even when the prescription's start date is in the past.
            var activation = plan.activatedAt().atZone(zone).toLocalDate();
            var first = plan.startDate().isAfter(activation) ? plan.startDate() : activation;
            var last = plan.endDate().isBefore(today) ? plan.endDate() : today;
            for (var date = first; !date.isAfter(last); date = date.plusDays(1)) {
                for (var hour : plan.scheduleHours()) {
                    // atZone moves gaps forward by their duration and chooses the earlier offset on overlaps.
                    var local = date.atTime(LocalTime.parse(hour)).atZone(zone);
                    var instant = local.toInstant();
                    if (instant.isBefore(plan.activatedAt())
                            || plan.stoppedAt() != null && !instant.isBefore(plan.stoppedAt())) {
                        continue;
                    }
                    var log = confirmations.get(new DoseKey(plan.planId(), instant));
                    var unconfirmed = date.isBefore(today) ? AdherenceStatus.MISSED : AdherenceStatus.PENDING;
                    doses.add(new Dose(plan, date, instant, local.toLocalTime().toString(),
                            log == null ? unconfirmed : log.getStatus(), log == null ? null : log.getConfirmedAt()));
                }
            }
        }
        doses.sort(Comparator.comparing(Dose::scheduledFor).thenComparing(dose -> dose.plan().planId()));
        return new DoseHistory(today, List.copyOf(doses));
    }

    List<Dose> dosesToday() {
        return doses.stream().filter(dose -> dose.date().equals(today)).toList();
    }

    /** Days without doses are neutral, and today cannot break the streak while it is still open. */
    Streak streak() {
        var completedDays = doses.stream().collect(Collectors.groupingBy(Dose::date, TreeMap::new,
                Collectors.reducing(true, Dose::confirmed, Boolean::logicalAnd)));
        int current = 0;
        int best = 0;
        LocalDate lastCompleted = null;
        for (var day : completedDays.entrySet()) {
            if (day.getValue()) {
                current++;
                best = Math.max(best, current);
                lastCompleted = day.getKey();
            } else if (day.getKey().isBefore(today)) {
                current = 0;
            }
        }
        return new Streak(current, best, lastCompleted);
    }
}
