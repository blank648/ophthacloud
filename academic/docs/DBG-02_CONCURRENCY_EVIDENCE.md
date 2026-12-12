# DBG-02 · Concurrency, midnight and plan-version evidence (gamification)

Owner: Dobrescu. Branch: `fix/dbg-concurrency-edges`. Run on 12 December 2026, `Europe/Bucharest`.

This closes the gamification items carried forward from `STABILIZATION_BUG_INVENTORY_RC1.md` (DBG-02): two simultaneous **first** confirmations from different sessions, retry across midnight, stopped or replaced plans, DST repeated hours and repeated times. No production code changed: the existing locking and dose rules already behaved as specified, and the new tests pin that behaviour.

## Why concurrent first confirmations cannot double-count

`AdherenceService.confirm` runs in one transaction, in this order:

1. `insert into gamification_profiles … on conflict do nothing`. A second transaction inserting the same patient waits for the first to commit, then does nothing.
2. `select … for update` on the profile row. Every confirmation of the same patient queues here.
3. Only after the lock: read the confirmations. A waiting session therefore sees the winner's committed row and returns its original status, timestamp and points without writing.

`UNIQUE (plan_id, scheduled_for)` remains the last line of defence.

## Unit tests (offline, part of `mvnw test`)

Nine tests added to `AdherenceEdgeCasesTest` under the `DBG-02` heading. The full backend suite is **147/147** green, including 6/6 ArchUnit.

| Case | Test |
| --- | --- |
| Second first-confirmation waits on the lock while the first commits, then returns the winner's result and writes nothing | `secondFirstConfirmationWaitingOnTheLockReturnsTheWinnersResult` |
| Lock returns no profile row → 404, nothing written | `lockedProfileWithoutAPatientRowIsNotFoundAndWritesNothing` |
| Retry after midnight when the plan ended the previous day | `retryAfterMidnightStillWorksWhenThePlanEndedYesterday` |
| A never-confirmed dose from yesterday is closed after midnight | `unconfirmedDoseFromYesterdayCannotBeConfirmedAfterMidnight` |
| An early confirmation survives a later plan replacement; E-02 shows only the new plan | `retryKeepsAnEarlyConfirmationAfterThePlanIsReplaced` |
| Stopped plan: doses before the exclusive `stopped_at` stay confirmable, at or after it return 422 | `stoppedPlanAcceptsOnlyDosesDueBeforeItsExclusiveStop` |
| The doctor's summary keeps the stopped plan's past doses | `stoppedPlanKeepsItsPastDosesInTheDoctorsSummary` |
| Fall-back repeated hour: only its first occurrence is a dose | `repeatedFallBackHourAcceptsOnlyItsFirstOccurrence` |
| Same time on two plans counts as two doses for progress and streak | `samePrescribedTimeOnTwoPlansCountsAsTwoDoses` |

## Live probe on PostgreSQL 16

Environment: PostgreSQL `16.16` (`postgres:16-alpine`) in Podman 5.8 on port 5435, empty volume, backend from this branch with the `local` profile (Flyway V1–V7 applied, demo seed). Script: [`academic/backend/scripts/dbg02_probe.py`](../backend/scripts/dbg02_probe.py).

The script logs the demo patient in twice (two different JWTs), has the demo doctor prescribe a plan with 11 doses a few minutes ahead, then:

| Probe | Result |
| --- | --- |
| 8 rounds, each firing 8 simultaneous **first** confirmations of one dose (4 per session); round 1 also races the creation of the gamification profile (0 rows before) | Every request HTTP 200 with one identical status and timestamp; exactly **1** `adherence_logs` row per dose; points +10 per dose (**+80** total) |
| Two different doses confirmed at the same instant from the two sessions | Both HTTP 200, points **+20** (no lost update) |
| Doctor replaces the plan (`replacesPlanId`) | Old plan `is_active = false`, `stopped_at` set |
| Parallel retries on the replaced plan's early confirmation | Original status and timestamp returned |
| Unconfirmed dose of the stopped plan after its stop | HTTP **422** `DOSE_WINDOW_CLOSED` |
| E-02 after replacement | Only the replacement dose, `PENDING` |
| Points after retries and the rejected dose | Unchanged |

Verdict: **18/18 checks passed, 0 errors in the backend log**, on a freshly created database. Retry across midnight was verified with unit tests only, because the live probe cannot move the server clock.

## Open item for Adrian (not fixed here)

**Plan replaced during a confirmation.** `confirm` reads the patient's plans without locking them. If the doctor's replacement commits between that read and the patient's commit, a dose of the old plan that falls after the new `stopped_at` can still be confirmed once (for example, an early 18:30 confirmation of a 20:00 dose while the plan is replaced at 18:30). The replacement plan then shows its own 20:00 dose, so the patient could earn points for both. The window is a few milliseconds and needs the doctor and patient to act in the same instant. Closing it means serialising against plan changes: for example, `clinicalamsler` taking the patient's gamification-profile lock or exposing a locked plan read in `TreatmentPlanQueryService`. That touches `clinicalamsler`, so it is left for the architect's decision.
