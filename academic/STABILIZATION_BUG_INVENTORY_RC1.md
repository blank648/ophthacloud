# E2-01 · RC1 verification and stabilization inventory

## RC1 baseline

| Item | Evidence |
| --- | --- |
| Candidate | `release/epic-review-rc1` from `main` and `origin/main` at `9d0a2c39864e63bef54c82fe8b4deb927353d671`. Verification ran on 10 December 2026 in `Europe/Bucharest`. |
| Runtime | OpenJDK 26 (`26+35-2893`), Node `25.9.0`, npm `11.12.1`, PostgreSQL `16.15` from `postgres:16-alpine`, headless Chromium `149.0.7827.22`. Project baselines are Java 21 and Node 20. |
| Backend offline gate | **138/138**, including **6/6 ArchUnit**, with zero failures, errors or skips. Maven ran offline with PostgreSQL stopped and all three academic ports idle. Both the unmodified command and the experimental Byte Buddy flag alone produced 113 Mockito initialization errors on this host. The offline rerun passed with the experimental flag and the cached Byte Buddy 1.14.19 startup agent. See BUG-RC1-01. |
| Frontend offline gate | **47/47 in 9 files** with `NODE_OPTIONS=--no-webstorage`. The unmodified Node 25 test command passed 32/47. `tsc --noEmit && vite build` succeeded without build warnings. Tests, build and live browser verification were repeated against a temporary snapshot of the committed frontend to exclude the pre-existing working-tree mock edit. |
| Clean-slate boot | Removed and recreated the academic Docker volume. `pg_isready` accepted connections and `psql` found **0 public tables** before backend start. Spring Boot `local` reported an empty schema, applied all seven Flyway migrations through V7, and initialized the Hibernate entity manager with `ddl-auto=validate`. `flyway_schema_history` showed seven successful rows. `LocalDemoSeed` produced one account for each expected role and one canonical patient, completed visit, consultation and active plan. Seed execution produced no errors. |
| Live browser verdict | **0 HTTP 5xx and 0 uncaught page errors** in both completed end-to-end passes and the separate diagnostic pass. Vite ran with `VITE_USE_MOCKS=false` on `localhost:5173`, proxying `/api` to Spring on `:8080`. |
| Teardown | Sent SIGTERM to Vite and Spring, then ran Compose `down -v` and `stop`. The Compose project had no remaining containers and ports `5173`, `8080` and `5435` had no listeners. |

The browser script retained console errors and warnings, uncaught exceptions, HTTP responses with status ≥400, and failed requests. The completed two-dose run recorded exactly one each of HTTP `409 APPOINTMENT_OVERLAP`, `422 DOSE_WINDOW_CLOSED`, and the simulated `401`. The midday run recorded one `409` and one simulated `401`. Chromium logged the corresponding resource errors and the two React Router future-flag warnings on document loads. Both end-to-end passes also recorded 90 canceled requests (`net::ERR_ABORTED`), primarily superseded search queries and reads during view changes. These had no HTTP error response. No generated password or JWT appears in the inventory.

## Golden-path E2E matrix

| Step | Verdict | Observed evidence |
| --- | --- | --- |
| E-05 · CNP and registration | Pass | A wrong checksum immediately displayed “Cifra de control a CNP-ului nu este corectă.” and marked the field invalid before submit. Valid synthetic CNP `5010201404636` created the account with HTTP 201 and `Cache-Control: no-store`. The panel rendered the email and exact temporary password from the response. It disappeared on dismissal. |
| E-05 · Search | Pass | The new patient was returned by name prefix `Sinteticheegd`, exact CNP, `07900744663` and normalized `+40790074463`, with one match for each search. |
| E-05 · Booking and logout | Pass | Popescu’s 30-minute visit at `13:45` Bucharest time on `2026-12-10` used `2026-12-10T11:45:00Z` in the request and returned HTTP 201 with `SCHEDULED`. The same slot returned HTTP 409 with `APPOINTMENT_OVERLAP`. UI copy read “Interval indisponibil. Medicul are deja o programare care se suprapune. Alege altă oră.” Logout returned to `/autentificare`. |
| E-06 · Agenda and consultation | Pass | Opened the same appointment from Popescu’s agenda. Saved AV `0.8 / 0.9`, TIO `19.5 / 18.0 mmHg`, biomicroscopy notes and `H40.1` with HTTP 201. Agenda showed “Finalizat”, PostgreSQL showed `COMPLETED`, and the saved consultation button was disabled. |
| E-06 · Prescription and logout | Pass | HTTP 201 and “Scheme active” showed `Timolol 0.5%`, `AO`, one drop per dose, start `2026-12-10`, end `2026-12-24`, hours `12:42` and `20:00` Bucharest time. The first dose was about 14 minutes ahead at confirmation. Logout returned to E-01. |
| E-01 → E-02 · Login and confirmation | Pass | Click 1 submitted the exact one-time credentials and opened `/pacient` directly at “Tratamentul de azi”. Click 2 submitted the visible dose. With the request held for 450 ms, the button showed “Se confirmă…” and was disabled until response. The POST reused the exact API dose key. The live `role=status` text and progressbar went from 0/2 to 1/2 (50%). `CONFIRMED_ON_TIME` added 10 points in the API and DB. Streak stayed at zero while the 20:00 dose was outstanding. BUG-RC1-08 records the UI points visibility gap. |
| CIC-06.1 · Preferences and logout | Pass | PATCH accepted the scale steps through `2.0` and contrast “Activ”. Reload restored both local visual preferences and returned to E-01 because the JWT is held in memory. After signing in again, GET `/api/me` and PostgreSQL independently returned scale `2.0` and high contrast true. Logout returned to E-01. |
| E-02 · Idempotency and DB | Pass | Two parallel same-key retries after the UI confirmation returned HTTP 200 with the original status, timestamp, 10 points and streak. `psql` found exactly **1 row** for the dose, **1 row** for the entire plan, and **10 total points** for the patient. |
| E-06 · Adherence and history | Pass | For `from=to=2026-12-10`, the clinician saw `100,0%` and one “La timp” history row for Timolol. The API returned one evaluated dose, one on-time confirmation, zero late, missed or pending evaluated doses. The 20:00 future dose was excluded as specified in §5.3. |
| E-02 · Midday and streak | Pass | The second end-to-end run prescribed `08:00` and `12:43` after noon. E-02 omitted the pre-activation 08:00 dose. The eligible dose confirmed in two clicks, progress went from 0/1 to 1/1, and UI/API/DB showed streak `0 → 1`. Two same-key retries preserved one row and 10 points. The doctor saw 100% and one on-time history row. |
| Diagnostic · JWT 401 and seeded patient | Pass | Canonical patient `pacient.demo@ophthacloud.ro` loaded two doses via HTTP 200. One simulated 401 on its protected confirmation returned the SPA to `/autentificare` with the session-expiry notice. A 1.2-second observation recorded one confirmation request and zero retries. |
| Diagnostic · Viewport and keyboard | Fail for focus visibility | Checked `1280×800` and `360×800` at 100% and 200% including E-01, E-02, E-05 registration and E-06 adherence. Narrow reception agenda/directory, date picker and clinician consultation were also sampled. The sampled layouts had no document-level horizontal overflow, clipped control text or visible actionable controls below 48×48 CSS px. Sampled clinical inputs had visible outlines. E-01 email and password lacked a visible keyboard focus indicator. See BUG-RC1-06. |

### PostgreSQL evidence

Run after the same-key retries and preference saves. Times below are UTC. Each row represents a separate newly created synthetic patient.

| Case | Patient ID | Plan ID | Scheduled / confirmed | Log rows for key / plan | Points / streak | Preferences |
| --- | --- | --- | --- | --- | --- | --- |
| Two doses | `515d6f5b-ad78-4504-a8cb-4e3bafa0951d` | `beb5682a-436b-4599-8fdf-42f6a576bfd9` | `10:42:00Z` / `10:27:56.949312Z` | 1 / 1 | 10 / 0 | `2.0 / true` |
| Midday | `571d9ca1-982d-4bc4-86c5-681d4c16d9ba` | `cdfc9775-2c8d-410f-9a28-251b26e71891` | `10:43:00Z` / `10:28:28.480014Z` | 1 / 1 | 10 / 1 | `2.0 / true` |

Both dose rows were `CONFIRMED_ON_TIME`. Both appointments were `COMPLETED`.

## Prioritized stabilization inventory

**P0 blockers** · None observed. **P1** indicates an important user-facing issue. **P2** covers polish, runtime warnings and demo reproducibility.

### DBG-01 · Proxy, session expiry, DTO and timezone

| ID | Severity | Affected file or screen | Exact reproduction and observed result | Owner |
| --- | --- | --- | --- | --- |
| BUG-RC1-01 | P2 | [Backend Maven POM](backend/pom.xml) and local Spring Boot startup | On this macOS host with OpenJDK 26, stop Compose and run the prescribed backend test command. Mockito cannot attach Byte Buddy dynamically, yielding 113 errors. Adding only `-Dnet.bytebuddy.experimental=true` leaves the errors. Run again with `-o` and `-DargLine="-Dnet.bytebuddy.experimental=true -javaagent:$HOME/.m2/repository/net/bytebuddy/byte-buddy-agent/1.14.19/byte-buddy-agent-1.14.19.jar"` to reproduce the 138-test pass. Java 26 still warns about `sun.misc.Unsafe::objectFieldOffset` in the test dependencies. On recompilation Maven also warned about missing `javax.annotation.meta.When.MAYBE`. Starting the `local` profile on this Java version emits Tomcat’s restricted `System::load` warning. | Adrian |
| BUG-RC1-02 | P2 | [Frontend package scripts](frontend/package.json), Vitest, accessibility preferences tests | With Node `25.9.0`, run `npm --prefix academic/frontend test`. Two files fail with 15 failed tests, including `localStorage.clear is not a function` and `localStorage.setItem is not a function`. Rerun with `NODE_OPTIONS=--no-webstorage` to pass all 47. | Iovan |
| BUG-RC1-03 | P2 | [React Router bootstrap](frontend/src/main.tsx), E-01 and all workspaces | Open or reload the Vite SPA in Chromium and inspect warnings. React Router v6 prints future-flag warnings for `v7_startTransition` and `v7_relativeSplatPath` on document load. Routing and the 401 redirect worked in the walkthrough. | Iovan |
| BUG-RC1-04 | P2 | [Backend application configuration](backend/src/main/resources/application.yml), clean boot logs | Start Spring Boot with the `local` profile against PostgreSQL 16. Hibernate logs `HHH90006001` twice for the incubating `hibernate.type.preferred_instant_jdbc_type` setting. Schema validation and the UTC round trip passed. | Adrian |

The live proxy, Romanian booking conflict, JSON fields used by the golden path, Bucharest-to-UTC conversion and simulated 401 all passed. Direct cross-origin deployment and the server-driven expiry timer remain follow-up probes.

### DBG-02 · Concurrency and prescription boundaries

| ID | Severity | Affected file or screen | Exact reproduction and observed result | Owner |
| --- | --- | --- | --- | --- |
| BUG-RC1-05 | P1 | E-02 [PatientDashboard](frontend/src/features/patient/PatientDashboard.tsx) | Around 12:28 Bucharest time confirm an eligible 12:42 dose on a plan with a second dose at 20:00. The evening dose immediately appears with enabled “Confirmă doza acum”. Click it before 18:00. The API correctly rejects the request with `422 DOSE_WINDOW_CLOSED`; the patient only learns that the window is closed after clicking. | Iovan |

The overlap, pending-button lock, concurrent retries after a confirmed write, and pre-activation midday boundary passed. Carry forward two simultaneous **first** confirmations from different sessions, retry across midnight, DST collisions and repeated times, and stopped or replaced plans. Suggested owners are Dobrescu and Adrian.

### DBG-03 · WCAG, mobile and search latency

| ID | Severity | Affected file or screen | Exact reproduction and observed result | Owner |
| --- | --- | --- | --- | --- |
| BUG-RC1-06 | P1 | E-01 [login input styles](frontend/src/index.css) | At `1280×800` or `360×800`, set text to 100% or 200% and Tab from the page header to email and password. Both inputs match `:focus-visible`, but their computed outline is `none`, with no focus shadow or wrapper border change. Reproduced with High Contrast on. The base input rule removes the outline in both themes. Adjacent buttons and sampled clinical inputs display a focus outline. | Iovan |
| BUG-RC1-07 | P2 | E-05 [ClinicalWorkspace](frontend/src/features/clinical/ClinicalWorkspace.tsx) and [ReceptionForms](frontend/src/features/clinical/ReceptionForms.tsx) | Open E-05 patient search or booking and type a CNP or an international phone number continuously. The network trace shows a GET on successive partial values and repeated cancellation of superseded requests. The final result is correct. The 10k-row benchmark is needed to quantify the cost. | Iovan |
| BUG-RC1-08 | P2 | E-02 [PatientDashboard](frontend/src/features/patient/PatientDashboard.tsx) | Sign in as a newly registered patient with one currently eligible dose and confirm it. The screen updates progress and the streak, while the 10-point award is observable only in the API and DB. There is no patient-facing points value or confirmation copy that mentions the award. | Iovan |

The full WCAG 2.1 AA audit, measured contrast, authenticated **10,000-row** CNP/name/phone benchmark (target **<300 ms**, with `EXPLAIN (ANALYZE, BUFFERS)`) and native date-picker verification on physical iOS and Android devices remain open for DBG-03. Suggested owners are Iovan for accessibility and devices, and Adrian for the benchmark.

### DBG-04 · Deterministic seed and demo rehearsals

| ID | Severity | Affected file or screen | Exact reproduction and observed result | Owner |
| --- | --- | --- | --- | --- |
| BUG-RC1-09 | P2 | [LocalDemoSeed](backend/src/main/java/ro/unibuc/fmi/ophthacloud/local/LocalDemoSeed.java), canonical E-02 | Initialize an empty database and start the `local` profile at about 12:28 Bucharest time. The seeded account shows two doses at 10:00 and 20:00. Neither scheduled time is within ±120 minutes of that rehearsal start. The seeded appointment uses boot time minus one hour, and the plan dates derive from the boot date. | Adrian |

Two automated verification passes completed with zero 5xx. DBG-04 still owns the deterministic demo fixture, two timed team rehearsals on a fresh fixture, and the `v0.1-epic-review` tag.
