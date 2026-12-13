package ro.unibuc.fmi.ophthacloud.gamification.service;

import com.fasterxml.jackson.databind.SerializationFeature;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.*;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.*;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.api.*;
import ro.unibuc.fmi.ophthacloud.common.*;
import ro.unibuc.fmi.ophthacloud.gamification.controller.AdherenceController;
import ro.unibuc.fmi.ophthacloud.gamification.domain.AdherenceStatus;
import ro.unibuc.fmi.ophthacloud.gamification.dto.*;
import ro.unibuc.fmi.ophthacloud.gamification.entity.*;
import ro.unibuc.fmi.ophthacloud.gamification.repository.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.PatientBookingQueryService;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.*;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class AdherenceEdgeCasesTest {
    private static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");
    private static final LocalDate DAY = LocalDate.of(2026, 12, 16);

    private final UUID user = UUID.randomUUID(), patient = UUID.randomUUID();
    private final TreatmentPlanQueryService plans = mock(TreatmentPlanQueryService.class);
    private final AdherenceLogRepository logs = mock(AdherenceLogRepository.class);
    private final GamificationProfileRepository profiles = mock(GamificationProfileRepository.class);
    private final PatientBookingQueryService booking = mock(PatientBookingQueryService.class);
    private final CurrentUserProvider current = () -> new AuthenticatedUser(user, "user@example.test", UserRole.PATIENT);
    private final List<TreatmentPlanSnapshotDto> prescribed = new ArrayList<>();
    private final List<AdherenceLogEntity> stored = new ArrayList<>();
    private final GamificationProfileEntity profile = new GamificationProfileEntity(patient);

    @BeforeEach
    void setUp() {
        when(booking.findPatientIdByUserId(user)).thenReturn(Optional.of(patient));
        when(plans.findPlansForPatientInWindow(eq(patient), any(), any())).thenAnswer(call -> prescribed.stream()
                .filter(plan -> !plan.startDate().isAfter(call.getArgument(2)) && !plan.endDate().isBefore(call.getArgument(1)))
                .toList());
        when(logs.findByPlanIdIn(any())).thenAnswer(call -> stored.stream()
                .filter(log -> call.<Collection<UUID>>getArgument(0).contains(log.getPlanId())).toList());
        when(logs.save(any())).thenAnswer(call -> {
            if (!stored.contains(call.<AdherenceLogEntity>getArgument(0))) {
                stored.add(call.getArgument(0));
            }
            return call.getArgument(0);
        });
        when(profiles.findById(patient)).thenReturn(Optional.of(profile));
        when(profiles.findLockedByPatientId(patient)).thenReturn(Optional.of(profile));
    }

    private static Instant at(LocalDate date, String time) {
        return date.atTime(LocalTime.parse(time)).atZone(ZONE).toInstant();
    }

    private AdherenceService serviceAt(Instant now) {
        return new AdherenceService(plans, logs, profiles, booking, current, Clock.fixed(now, ZONE));
    }

    private UUID prescribe(Instant activatedAt, Instant stoppedAt, String... hours) {
        return prescribeUntil(DAY.plusDays(30), activatedAt, stoppedAt, hours);
    }

    private UUID prescribeUntil(LocalDate endDate, Instant activatedAt, Instant stoppedAt, String... hours) {
        var plan = new TreatmentPlanSnapshotDto(UUID.randomUUID(), patient, "Timolol 0.5%", TargetEye.AO, 1, List.of(hours),
                activatedAt.atZone(ZONE).toLocalDate(), endDate, activatedAt, stoppedAt, stoppedAt == null);
        prescribed.add(plan);
        return plan.planId();
    }

    /** Simulates the doctor replacing a plan: the old version gets stoppedAt, as TreatmentPlanEntity.stop does. */
    private void stop(UUID planId, Instant stoppedAt) {
        prescribed.replaceAll(plan -> !plan.planId().equals(planId) ? plan : new TreatmentPlanSnapshotDto(plan.planId(),
                plan.patientId(), plan.medicationName(), plan.targetEye(), plan.dropsPerDose(), plan.scheduleHours(),
                plan.startDate(), plan.endDate(), plan.activatedAt(), stoppedAt, false));
    }

    private void confirmed(UUID plan, LocalDate date, String hour) {
        stored.add(new AdherenceLogEntity(null, plan, at(date, hour), at(date, hour), AdherenceStatus.CONFIRMED_ON_TIME));
    }

    private ConfirmDoseResponse confirm(Instant now, UUID plan, Instant scheduledFor) {
        return serviceAt(now).confirm(new ConfirmDoseRequest(plan, scheduledFor));
    }

    private void assertWindowClosed(Instant now, UUID plan, Instant scheduledFor) {
        assertThatThrownBy(() -> confirm(now, plan, scheduledFor)).isInstanceOf(BusinessRuleException.class)
                .extracting("code").isEqualTo("DOSE_WINDOW_CLOSED");
        verify(logs, never()).save(any());
        assertThat(profile.getTotalPoints()).isZero();
    }

    @ParameterizedTest
    @CsvSource({"08:00:00,CONFIRMED_ON_TIME,10", "12:00:00,CONFIRMED_ON_TIME,10",
            "12:00:01,CONFIRMED_LATE,5", "23:59:59,CONFIRMED_LATE,5"})
    void classifiesConfirmationAtTheLimitsOfTheWindow(String time, AdherenceStatus status, int points) {
        var plan = prescribe(at(DAY, "00:00"), null, "10:00", "20:00");
        var response = confirm(at(DAY, time), plan, at(DAY, "10:00"));
        assertThat(response).isEqualTo(new ConfirmDoseResponse(status, at(DAY, time), 1, 2, 50, 0, 0, points, true));
    }

    @Test
    void rejectsDosesConfirmedTooEarlyOrOnAnotherDayAndUnknownHours() {
        var plan = prescribe(at(DAY.minusDays(1), "00:00"), null, "00:30", "10:00", "23:30");
        assertWindowClosed(at(DAY, "07:59:59"), plan, at(DAY, "10:00"));
        assertWindowClosed(at(DAY, "00:15"), plan, at(DAY.minusDays(1), "23:30"));
        assertWindowClosed(at(DAY, "23:45"), plan, at(DAY.plusDays(1), "00:30"));
        assertWindowClosed(at(DAY, "10:00"), plan, at(DAY, "10:01"));
        assertWindowClosed(at(DAY, "10:00"), plan, Instant.MAX);
        assertWindowClosed(at(DAY, "10:00"), plan, Instant.MIN);
    }

    @Test
    void hidesPlansThatDoNotBelongToThePatient() {
        prescribe(at(DAY, "00:00"), null, "10:00");
        assertThatThrownBy(() -> confirm(at(DAY, "10:00"), UUID.randomUUID(), at(DAY, "10:00")))
                .isInstanceOf(ResourceNotFoundException.class);
        verify(logs, never()).save(any());
    }

    @Test
    void retryAfterMidnightKeepsTheOriginalConfirmation() {
        var plan = prescribe(at(DAY, "00:00"), null, "23:30");
        var first = confirm(at(DAY, "23:50").plusNanos(123_456_789), plan, at(DAY, "23:30"));
        var retry = confirm(at(DAY.plusDays(1), "00:05"), plan, at(DAY, "23:30"));
        assertThat(first.confirmedAt()).isEqualTo(at(DAY, "23:50").plusNanos(123_456_000));
        assertThat(retry.confirmedAt()).isEqualTo(first.confirmedAt());
        assertThat(retry.status()).isEqualTo(first.status());
        assertThat(retry.totalPoints()).isEqualTo(10);
        assertThat(retry.currentStreak()).isEqualTo(1);
        verify(logs, times(1)).save(any());
    }

    @Test
    void profileIsCreatedAndLockedBeforeConfirmationsAreRead() {
        var plan = prescribe(at(DAY, "00:00"), null, "10:00");
        confirm(at(DAY, "10:00"), plan, at(DAY, "10:00"));
        var order = inOrder(profiles, logs);
        order.verify(profiles).createIfMissing(patient);
        order.verify(profiles).findLockedByPatientId(patient);
        order.verify(logs).findByPlanIdIn(any());
        order.verify(logs).save(any());
    }

    @Test
    void confirmingReusesAMaterializedPendingRow() {
        var plan = prescribe(at(DAY, "00:00"), null, "10:00");
        stored.add(new AdherenceLogEntity(null, plan, at(DAY, "10:00"), null, AdherenceStatus.PENDING));
        assertThat(confirm(at(DAY, "10:05"), plan, at(DAY, "10:00")).confirmedToday()).isEqualTo(1);
        assertThat(stored).singleElement().extracting(AdherenceLogEntity::getStatus)
                .isEqualTo(AdherenceStatus.CONFIRMED_ON_TIME);
    }

    @Test
    void prescriptionIssuedAtNoonHasNoRetroactiveMorningDose() {
        var plan = prescribe(at(DAY, "12:00"), null, "08:00", "20:00");
        var today = serviceAt(at(DAY, "12:30")).today();
        assertThat(today.doses()).extracting(ScheduledDoseDto::localTime).containsExactly("20:00");
        assertThat(today.nextDose()).isEqualTo(
                new NextDoseDto(plan, "Timolol 0.5%", TargetEye.AO, 1, at(DAY, "20:00"), "20:00"));
        assertWindowClosed(at(DAY, "12:30"), plan, at(DAY, "08:00"));
    }

    @Test
    void replacedPlanKeepsOnlyDosesBeforeItsExclusiveEnd() {
        var old = prescribe(at(DAY, "00:00"), at(DAY, "14:00"), "10:00", "14:00", "20:00");
        var replacement = prescribe(at(DAY, "14:00"), null, "09:00", "14:00", "21:00");
        var doses = serviceAt(at(DAY, "14:00")).today().doses();
        assertThat(doses).extracting(ScheduledDoseDto::planId, ScheduledDoseDto::localTime)
                .containsExactly(tuple(old, "10:00"), tuple(replacement, "14:00"), tuple(replacement, "21:00"));
    }

    @Test
    void todayReportsNextDoseAndCompletedAndEmptyStates() {
        var now = at(DAY, "10:10");
        assertThat(serviceAt(now).today()).isEqualTo(
                new TodayAdherenceResponse(DAY, null, List.of(), 0, 0, 0, 0, 0, true));
        var plan = prescribe(at(DAY, "00:00"), null, "10:00", "15:00", "20:00");
        confirmed(plan, DAY, "10:00");
        var partial = serviceAt(now).today();
        assertThat(partial.dailyProgressPercent()).isEqualTo(33);
        assertThat(partial.nextDose().scheduledFor()).isEqualTo(Instant.parse("2026-12-16T13:00:00Z"));
        confirmed(plan, DAY, "15:00");
        confirmed(plan, DAY, "20:00");
        var complete = serviceAt(at(DAY, "20:10")).today();
        assertThat(complete.nextDose()).isNull();
        assertThat(complete.dailyProgressPercent()).isEqualTo(100);
        assertThat(complete.currentStreak()).isEqualTo(1);
        verify(profiles, never()).createIfMissing(any());
    }

    @Test
    void streakGrowsOnlyWhenEveryDoseOfTheDayIsConfirmed() {
        var plan = prescribe(at(DAY.minusDays(2), "00:00"), null, "10:00", "20:00");
        for (var date : List.of(DAY.minusDays(2), DAY.minusDays(1))) {
            confirmed(plan, date, "10:00");
            confirmed(plan, date, "20:00");
        }
        assertThat(confirm(at(DAY, "10:00"), plan, at(DAY, "10:00")).currentStreak()).isEqualTo(2);
        assertThat(confirm(at(DAY, "20:00"), plan, at(DAY, "20:00")).currentStreak()).isEqualTo(3);
        assertThat(profile.getCurrentStreak()).isEqualTo(3);
        assertThat(profile.getBestStreak()).isEqualTo(3);
        assertThat(profile.getLastCompletedDate()).isEqualTo(DAY);
    }

    @Test
    void missedDayResetsTheStreakButKeepsTheRecord() {
        var plan = prescribe(at(DAY.minusDays(3), "00:00"), null, "10:00");
        confirmed(plan, DAY.minusDays(3), "10:00");
        confirmed(plan, DAY.minusDays(2), "10:00");
        assertThat(serviceAt(at(DAY, "09:00")).today().currentStreak()).isZero();
        assertThat(confirm(at(DAY, "10:00"), plan, at(DAY, "10:00")).currentStreak()).isEqualTo(1);
        assertThat(profile.getBestStreak()).isEqualTo(2);
    }

    @Test
    void daysWithoutPrescribedDosesAreNeutralForTheStreak() {
        var old = prescribe(at(DAY.minusDays(5), "00:00"), at(DAY.minusDays(4), "00:00"), "10:00");
        confirmed(old, DAY.minusDays(5), "10:00");
        var plan = prescribe(at(DAY, "00:00"), null, "10:00");
        assertThat(confirm(at(DAY, "10:00"), plan, at(DAY, "10:00")).currentStreak()).isEqualTo(2);
    }

    @Test
    void clockChangesShiftMissingHoursAndUseTheFirstRepeatedHour() {
        var spring = LocalDate.of(2026, 3, 29);
        prescribe(at(spring, "00:00"), null, "03:30");
        var shifted = serviceAt(at(spring, "12:00")).today().doses().getFirst();
        assertThat(shifted.scheduledFor()).isEqualTo(Instant.parse("2026-03-29T01:30:00Z"));
        assertThat(shifted.localTime()).isEqualTo("04:30");
        prescribed.clear();
        var fall = LocalDate.of(2026, 10, 25);
        prescribe(at(fall, "00:00"), null, "03:30");
        assertThat(serviceAt(at(fall, "12:00")).today().doses()).singleElement()
                .extracting(ScheduledDoseDto::scheduledFor).isEqualTo(Instant.parse("2026-10-25T00:30:00Z"));
    }

    private AdherenceSummaryResponse summary(Instant now, LocalDate from, LocalDate to, int page, int size) {
        when(booking.isDoctorAssignedToPatient(user, patient)).thenReturn(true);
        when(booking.hasMedicalConsent(patient)).thenReturn(true);
        return serviceAt(now).summary(patient, from, to, page, size);
    }

    @Test
    void doctorSummaryRequiresConsentAfterAssignment() throws Exception {
        when(booking.isDoctorAssignedToPatient(user, patient)).thenReturn(true);
        api(at(DAY, "12:00")).perform(get("/api/adherence/{id}/summary", patient)
                        .param("from", DAY.toString()).param("to", DAY.toString()))
                .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.code").value("CONSENT_REQUIRED"));
        verifyNoInteractions(plans, logs);
    }

    @Test
    void summaryExcludesFutureDosesUnlessTheyAreAlreadyConfirmed() {
        var plan = prescribe(at(DAY, "00:00"), null, "08:00", "20:00");
        confirmed(plan, DAY, "08:00");
        var noon = summary(at(DAY, "12:00"), DAY, DAY, 0, 20);
        assertThat(noon.expected()).isEqualTo(1);
        assertThat(noon.adherencePercent()).isEqualByComparingTo("100.0");
        confirm(at(DAY, "18:30"), plan, at(DAY, "20:00"));
        assertThat(summary(at(DAY, "18:31"), DAY, DAY, 0, 20).expected()).isEqualTo(2);
    }

    @Test
    void summaryCountsOverdueDosesAndRoundsToOneDecimal() {
        var plan = prescribe(at(DAY.minusDays(1), "00:00"), null, "08:00", "20:00");
        confirmed(plan, DAY.minusDays(1), "08:00");
        stored.add(new AdherenceLogEntity(null, plan, at(DAY, "08:00"), at(DAY, "11:00"), AdherenceStatus.CONFIRMED_LATE));
        var noon = summary(at(DAY, "12:00"), DAY.minusDays(1), DAY, 0, 20);
        assertThat(noon.adherencePercent()).isEqualTo(new BigDecimal("66.7"));
        var evening = summary(at(DAY, "20:00"), DAY.minusDays(1), DAY, 0, 20);
        assertThat(List.of(evening.expected(), evening.confirmedOnTime(), evening.confirmedLate(), evening.missed(),
                evening.pending())).containsExactly(4, 1, 1, 1, 1);
        assertThat(evening.adherencePercent()).isEqualTo(new BigDecimal("50.0"));
    }

    @Test
    void threeOfFourDosesOnAClosedDayGiveSeventyFivePercent() {
        var plan = prescribe(at(DAY, "00:00"), null, "08:00", "12:00", "16:00", "20:00");
        List.of("08:00", "12:00", "16:00").forEach(hour -> confirmed(plan, DAY, hour));
        assertThat(summary(at(DAY.plusDays(1), "07:00"), DAY, DAY, 0, 20).adherencePercent())
                .isEqualTo(new BigDecimal("75.0"));
    }

    @Test
    void summaryWithoutEvaluableDosesHasNoPercentage() {
        prescribe(at(DAY, "12:00"), null, "08:00", "20:00");
        var result = summary(at(DAY, "12:30"), DAY, DAY, 0, 20);
        assertThat(result.expected()).isZero();
        assertThat(result.adherencePercent()).isNull();
        assertThat(result.history().items()).isEmpty();
    }

    @Test
    void historyIsPagedNewestFirstWithinTheInclusiveRange() {
        prescribe(at(DAY.minusDays(4), "00:00"), null, "10:00");
        var now = at(DAY, "12:00");
        var page = summary(now, DAY.minusDays(3), DAY.minusDays(1), 0, 2).history();
        assertThat(page.total()).isEqualTo(3);
        assertThat(page.items()).extracting(AdherenceHistoryItemDto::scheduledFor)
                .containsExactly(at(DAY.minusDays(1), "10:00"), at(DAY.minusDays(2), "10:00"));
        assertThat(summary(now, DAY.minusDays(3), DAY.minusDays(1), 1, 2).history().items()).hasSize(1);
        assertThat(summary(now, DAY, DAY, Integer.MAX_VALUE, 500).history().size()).isEqualTo(50);
    }

    @Test
    void summaryRequiresAssignmentAndValidParameters() {
        assertThatThrownBy(() -> serviceAt(at(DAY, "12:00")).summary(patient, DAY, DAY, 0, 20))
                .isInstanceOf(ResourceNotFoundException.class);
        verifyNoInteractions(plans, logs);
        assertThatThrownBy(() -> summary(at(DAY, "12:00"), DAY, DAY.minusDays(1), 0, 20))
                .isInstanceOf(BusinessRuleException.class).extracting("code").isEqualTo("INVALID_DATE_RANGE");
        assertThatThrownBy(() -> summary(at(DAY, "12:00"), DAY, DAY, -1, 20))
                .isInstanceOf(BusinessRuleException.class).extracting("code").isEqualTo("INVALID_PAGE");
    }

    // ---- DBG-02: concurrency, midnight and plan-version boundaries ----

    @Test
    void secondFirstConfirmationWaitingOnTheLockReturnsTheWinnersResult() {
        var plan = prescribe(at(DAY, "00:00"), null, "10:00", "20:00");
        // Session B blocks on the profile lock while session A confirms and commits; B's lock is granted afterwards.
        when(profiles.findLockedByPatientId(patient)).thenAnswer(call -> {
            stored.add(new AdherenceLogEntity(null, plan, at(DAY, "10:00"), at(DAY, "10:01"), AdherenceStatus.CONFIRMED_ON_TIME));
            profile.setTotalPoints(10);
            return Optional.of(profile);
        });

        var sessionB = confirm(at(DAY, "10:02"), plan, at(DAY, "10:00"));

        assertThat(sessionB).isEqualTo(new ConfirmDoseResponse(AdherenceStatus.CONFIRMED_ON_TIME, at(DAY, "10:01"),
                1, 2, 50, 0, 0, 10, true));
        assertThat(stored).hasSize(1);
        verify(logs, never()).save(any());
    }

    @Test
    void lockedProfileWithoutAPatientRowIsNotFoundAndWritesNothing() {
        var plan = prescribe(at(DAY, "00:00"), null, "10:00");
        when(profiles.findLockedByPatientId(patient)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> confirm(at(DAY, "10:00"), plan, at(DAY, "10:00")))
                .isInstanceOf(ResourceNotFoundException.class);
        verify(logs, never()).save(any());
    }

    @Test
    void retryAfterMidnightStillWorksWhenThePlanEndedYesterday() {
        var plan = prescribeUntil(DAY, at(DAY, "00:00"), null, "23:30");
        var first = confirm(at(DAY, "23:40"), plan, at(DAY, "23:30"));

        var retry = confirm(at(DAY.plusDays(1), "00:10"), plan, at(DAY, "23:30"));

        assertThat(retry.confirmedAt()).isEqualTo(first.confirmedAt());
        assertThat(retry.status()).isEqualTo(AdherenceStatus.CONFIRMED_ON_TIME);
        assertThat(retry.totalPoints()).isEqualTo(10);
        assertThat(retry.expectedToday()).isZero();
        assertThat(retry.currentStreak()).isEqualTo(1);
        verify(logs, times(1)).save(any());
    }

    @Test
    void unconfirmedDoseFromYesterdayCannotBeConfirmedAfterMidnight() {
        var plan = prescribe(at(DAY, "00:00"), null, "23:30");
        assertWindowClosed(at(DAY.plusDays(1), "00:10"), plan, at(DAY, "23:30"));
    }

    @Test
    void retryKeepsAnEarlyConfirmationAfterThePlanIsReplaced() {
        var old = prescribe(at(DAY, "00:00"), null, "20:00");
        var first = confirm(at(DAY, "18:30"), old, at(DAY, "20:00"));
        stop(old, at(DAY, "19:00"));
        var replacement = prescribe(at(DAY, "19:00"), null, "20:00");

        var retry = confirm(at(DAY, "19:05"), old, at(DAY, "20:00"));

        assertThat(retry.confirmedAt()).isEqualTo(first.confirmedAt());
        assertThat(retry.totalPoints()).isEqualTo(10);
        assertThat(serviceAt(at(DAY, "19:05")).today().doses())
                .extracting(ScheduledDoseDto::planId, ScheduledDoseDto::status)
                .containsExactly(tuple(replacement, AdherenceStatus.PENDING));
        verify(logs, times(1)).save(any());
    }

    @Test
    void stoppedPlanAcceptsOnlyDosesDueBeforeItsExclusiveStop() {
        var old = prescribe(at(DAY, "00:00"), null, "10:00", "14:00", "20:00");
        stop(old, at(DAY, "14:00"));
        var replacement = prescribe(at(DAY, "14:00"), null, "14:00", "20:00");
        var now = at(DAY, "14:30");

        for (var hour : List.of("14:00", "20:00")) {
            assertThatThrownBy(() -> confirm(now, old, at(DAY, hour))).isInstanceOf(BusinessRuleException.class)
                    .extracting("code").isEqualTo("DOSE_WINDOW_CLOSED");
        }
        assertThat(confirm(now, old, at(DAY, "10:00")).status()).isEqualTo(AdherenceStatus.CONFIRMED_LATE);
        var latest = confirm(now, replacement, at(DAY, "14:00"));

        assertThat(latest.status()).isEqualTo(AdherenceStatus.CONFIRMED_ON_TIME);
        assertThat(latest.totalPoints()).isEqualTo(15);
        assertThat(List.of(latest.confirmedToday(), latest.expectedToday())).containsExactly(2, 3);
    }

    @Test
    void stoppedPlanKeepsItsPastDosesInTheDoctorsSummary() {
        var old = prescribe(at(DAY.minusDays(1), "00:00"), null, "10:00");
        confirmed(old, DAY.minusDays(1), "10:00");
        stop(old, at(DAY, "08:00"));
        prescribe(at(DAY, "08:00"), null, "10:00");

        var summary = summary(at(DAY, "12:00"), DAY.minusDays(1), DAY, 0, 20);

        assertThat(List.of(summary.expected(), summary.confirmedOnTime(), summary.pending())).containsExactly(2, 1, 1);
        assertThat(summary.history().items()).extracting(AdherenceHistoryItemDto::planId).last().isEqualTo(old);
    }

    @Test
    void repeatedFallBackHourAcceptsOnlyItsFirstOccurrence() {
        var fall = LocalDate.of(2026, 10, 25);
        var plan = prescribe(at(fall, "00:00"), null, "03:30");
        var now = Instant.parse("2026-10-25T01:40:00Z");

        assertThatThrownBy(() -> confirm(now, plan, Instant.parse("2026-10-25T01:30:00Z")))
                .isInstanceOf(BusinessRuleException.class).extracting("code").isEqualTo("DOSE_WINDOW_CLOSED");
        assertThat(confirm(now, plan, Instant.parse("2026-10-25T00:30:00Z")).status())
                .isEqualTo(AdherenceStatus.CONFIRMED_ON_TIME);
    }

    @Test
    void samePrescribedTimeOnTwoPlansCountsAsTwoDoses() {
        var first = prescribe(at(DAY, "00:00"), null, "10:00");
        var second = prescribe(at(DAY, "00:00"), null, "10:00");

        var afterFirst = confirm(at(DAY, "10:00"), first, at(DAY, "10:00"));
        var afterSecond = confirm(at(DAY, "10:01"), second, at(DAY, "10:00"));

        assertThat(List.of(afterFirst.confirmedToday(), afterFirst.expectedToday(), afterFirst.currentStreak()))
                .containsExactly(1, 2, 0);
        assertThat(List.of(afterSecond.confirmedToday(), afterSecond.currentStreak(), afterSecond.totalPoints()))
                .containsExactly(2, 1, 20);
    }

    private MockMvc api(Instant now) {
        // Spring Boot writes ISO dates by default; a standalone MockMvc setup does not.
        var json = Jackson2ObjectMapperBuilder.json().featuresToDisable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS).build();
        return MockMvcBuilders.standaloneSetup(new AdherenceController(serviceAt(now)))
                .setMessageConverters(new MappingJackson2HttpMessageConverter(json))
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    @Test
    void endpointsFollowTheJsonContract() throws Exception {
        var plan = prescribe(at(DAY, "00:00"), null, "10:00", "20:00");
        var api = api(at(DAY, "10:05"));
        api.perform(get("/api/adherence/today")).andExpect(status().isOk())
                .andExpect(jsonPath("$.clinicDate").value("2026-12-16"))
                .andExpect(jsonPath("$.nextDose.scheduledFor").value("2026-12-16T08:00:00Z"));
        api.perform(post("/api/adherence/confirm").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"planId\":\"%s\",\"scheduledFor\":\"2026-12-16T08:00:00Z\"}".formatted(plan)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.confirmedAt").value("2026-12-16T08:05:00Z"));
        when(booking.isDoctorAssignedToPatient(user, patient)).thenReturn(true);
        when(booking.hasMedicalConsent(patient)).thenReturn(true);
        api.perform(get("/api/adherence/{id}/summary", patient).param("from", "2026-12-16").param("to", "2026-12-16"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.adherencePercent").value(100.0))
                .andExpect(jsonPath("$.history.total").value(1));
    }

    @Test
    void invalidRequestsReturnControlledClientErrors() throws Exception {
        var plan = prescribe(at(DAY, "00:00"), null, "20:00");
        var api = api(at(DAY, "10:00"));
        api.perform(post("/api/adherence/confirm").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
        api.perform(post("/api/adherence/confirm").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"planId\":\"%s\",\"scheduledFor\":\"2026-12-16T18:00:00Z\"}".formatted(plan)))
                .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.code").value("DOSE_WINDOW_CLOSED"));
        api.perform(get("/api/adherence/{id}/summary", patient).param("from", "16-12-2026").param("to", "2026-12-16"))
                .andExpect(status().isBadRequest());
        api.perform(get("/api/adherence/{id}/summary", patient)).andExpect(status().isBadRequest());
    }
}
