package ro.unibuc.fmi.ophthacloud.gamification.service;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.api.*;
import ro.unibuc.fmi.ophthacloud.gamification.domain.AdherenceStatus;
import ro.unibuc.fmi.ophthacloud.gamification.dto.*;
import ro.unibuc.fmi.ophthacloud.gamification.entity.*;
import ro.unibuc.fmi.ophthacloud.gamification.repository.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.PatientBookingQueryService;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class AdherenceServiceTest {
    private static final LocalDate DAY = LocalDate.of(2026, 12, 16);
    private static final Instant DOSE_AT_10 = Instant.parse("2026-12-16T08:00:00Z"); // 10:00 in Bucharest
    private static final Instant NOW_10_05 = Instant.parse("2026-12-16T08:05:00Z");  // 10:05 in Bucharest

    private final UUID userId = UUID.randomUUID();
    private final UUID patientId = UUID.randomUUID();
    private final UUID planId = UUID.randomUUID();

    private final TreatmentPlanQueryService plans = mock(TreatmentPlanQueryService.class);
    private final AdherenceLogRepository logs = mock(AdherenceLogRepository.class);
    private final GamificationProfileRepository profiles = mock(GamificationProfileRepository.class);
    private final PatientBookingQueryService booking = mock(PatientBookingQueryService.class);
    private final CurrentUserProvider current = mock(CurrentUserProvider.class);
    private final Clock clock = Clock.fixed(NOW_10_05, ZoneId.of("Europe/Bucharest"));

    private final List<AdherenceLogEntity> savedLogs = new ArrayList<>();
    private final AdherenceService service = new AdherenceService(plans, logs, profiles, booking, current, clock);

    @BeforeEach
    void setUp() {
        // The signed-in patient
        when(current.currentUser()).thenReturn(new AuthenticatedUser(userId, "pacient@example.test", UserRole.PATIENT));
        when(booking.findPatientIdByUserId(userId)).thenReturn(Optional.of(patientId));
        when(profiles.findLockedByPatientId(patientId)).thenReturn(Optional.of(new GamificationProfileEntity(patientId)));

        // One prescription with doses at 10:00 and 20:00, active since midnight
        var plan = new TreatmentPlanSnapshotDto(planId, patientId, "Timolol 0.5%", TargetEye.AO, 1,
                List.of("10:00", "20:00"), DAY, DAY.plusDays(30), Instant.parse("2026-12-15T22:00:00Z"), null, true);
        when(plans.findPlansForPatientInWindow(any(), any(), any())).thenReturn(List.of(plan));

        // A small in-memory table: save() adds a row, findByPlanIdIn() returns the rows
        when(logs.findByPlanIdIn(any())).thenReturn(savedLogs);
        when(logs.save(any())).thenAnswer(call -> {
            AdherenceLogEntity log = call.getArgument(0);
            savedLogs.add(log);
            return log;
        });
    }
    //Test 1
    @Test
    void confirmingFiveMinutesLateIsOnTimeAndGivesTenPoints() {
        // Arrange
        var request = new ConfirmDoseRequest(planId, DOSE_AT_10);

        // Act
        var response = service.confirm(request);

        // Assert
        assertThat(response.status()).isEqualTo(AdherenceStatus.CONFIRMED_ON_TIME);
        assertThat(response.totalPoints()).isEqualTo(10);
    }

    // Test 2: dublu-click
    @Test
    void doubleClickDoesNotGivePointsTwice() {
        // Arrange
        var request = new ConfirmDoseRequest(planId, DOSE_AT_10);

        // Act
        var first = service.confirm(request);
        var second = service.confirm(request);

        // Assert
        assertThat(second).isEqualTo(first);
        assertThat(second.totalPoints()).isEqualTo(10);
        assertThat(savedLogs).hasSize(1);
    }
}
