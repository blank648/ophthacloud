package ro.unibuc.fmi.ophthacloud.clinicalamsler.service;

import java.time.*;
import java.util.*;
import java.util.regex.Pattern;
import ro.unibuc.fmi.ophthacloud.common.BusinessRuleException;

final class PlanSchedule {
    private static final Pattern HOUR = Pattern.compile("(?:[01][0-9]|2[0-3]):[0-5][0-9]");

    private PlanSchedule() {}

    static List<String> validate(List<String> hours, LocalDate start, LocalDate end, ZoneId zone) {
        if (hours == null || hours.isEmpty()) {
            throw invalidHours();
        }
        var sorted = new TreeSet<String>();
        for (String hour : hours) {
            if (hour == null || !HOUR.matcher(hour).matches() || !sorted.add(hour)) {
                throw invalidHours();
            }
        }
        if (sorted.size() > 1) {
            checkTransitions(sorted.stream().map(LocalTime::parse).toList(), start, end, zone);
        }
        return List.copyOf(sorted);
    }

    private static void checkTransitions(List<LocalTime> hours, LocalDate start, LocalDate end, ZoneId zone) {
        var rules = zone.getRules();
        var cursor = start.atStartOfDay(zone).toInstant().minusNanos(1);
        for (var change = rules.nextTransition(cursor); change != null; change = rules.nextTransition(cursor)) {
            var date = change.getDateTimeBefore().toLocalDate();
            if (date.isAfter(end)) {
                return;
            }
            var instants = new HashSet<Instant>();
            for (var hour : hours) {
                // atZone moves gaps forward by their duration and chooses the earlier offset on overlaps.
                if (!instants.add(date.atTime(hour).atZone(zone).toInstant())) {
                    throw new BusinessRuleException("AMBIGUOUS_DST_SCHEDULE", "Two doses resolve to the same instant");
                }
            }
            cursor = change.getInstant();
        }
    }

    private static BusinessRuleException invalidHours() {
        return new BusinessRuleException("INVALID_SCHEDULE_HOURS", "Provide distinct local times in HH:mm format");
    }
}
