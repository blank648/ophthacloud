"""DBG-02 live probe: concurrent FIRST confirmations from two sessions, and a replaced plan.

Runs against the local profile (seeded demo accounts) on http://localhost:8080 and
PostgreSQL 16 in the academic container (Podman or Docker). Prints evidence; exits non-zero on any failure.
Not part of `mvnw test`: it needs the running backend and database.

Usage (from the repository root, backend started with the `local` profile):
    python academic/backend/scripts/dbg02_probe.py            # Podman
    CONTAINER_CLI=docker python academic/backend/scripts/dbg02_probe.py
"""
import json, os, subprocess, sys, threading, time, urllib.request, urllib.error
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

API = "http://localhost:8080/api"
PASSWORD = "OphthaDemo!2026#19"
CONSULTATION = "50000000-0000-4000-8000-000000000019"
PATIENT = "20000000-0000-4000-8000-000000000019"
ZONE = ZoneInfo("Europe/Bucharest")
failures = []


def call(method, path, token=None, body=None):
    req = urllib.request.Request(API + path, method=method,
                                 data=None if body is None else json.dumps(body).encode())
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"null")


def login(email):
    status, body = call("POST", "/auth/login", body={"email": email, "password": PASSWORD})
    assert status == 200, (status, body)
    return body["accessToken"]


def sql(query):
    out = subprocess.run([os.environ.get("CONTAINER_CLI", "podman"), "exec", "ophthacloud-academic-db", "psql",
                          "-U", "ophthacloud", "-d", "ophthacloud_academic", "-Atc", query],
                         capture_output=True, text=True, check=True)
    return out.stdout.strip()


def check(ok, message):
    print(("PASS " if ok else "FAIL ") + message)
    if not ok:
        failures.append(message)


def fire_together(requests):
    """Send all requests at the same instant from separate threads; return results in order."""
    barrier = threading.Barrier(len(requests))
    results = [None] * len(requests)

    def worker(i, token, body):
        barrier.wait()
        results[i] = call("POST", "/adherence/confirm", token, body)

    threads = [threading.Thread(target=worker, args=(i, t, b)) for i, (t, b) in enumerate(requests)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return results


session_a = login("pacient.demo@ophthacloud.ro")
time.sleep(1.1)  # JWT iat has 1-second resolution; a second login in the same second yields the same token
session_b = login("pacient.demo@ophthacloud.ro")
doctor = login("dr.popescu@ophthacloud.ro")
check(session_a != session_b, "two independent patient sessions (different JWTs)")
profile_before = sql(f"select count(*) from gamification_profiles where patient_id = '{PATIENT}'")
print(f"profile rows before first confirmation: {profile_before}")

# Doses a few minutes ahead, so they are pending, inside the ±120 min window, and after activation.
now = datetime.now(ZONE)
hours = sorted({(now + timedelta(minutes=3 + 2 * i)).strftime("%H:%M") for i in range(11)})
assert all(h > now.strftime("%H:%M") for h in hours), "too close to midnight for this probe"
today = now.date().isoformat()
status, plan = call("POST", "/treatment-plans", doctor, {
    "consultationId": CONSULTATION, "medicationName": "Probe DBG-02", "targetEye": "OD", "dropsPerDose": 1,
    "scheduleHours": hours, "startDate": today, "endDate": (now.date() + timedelta(days=5)).isoformat()})
check(status == 201, f"doctor prescribed probe plan {plan.get('planId')} with hours {hours}")
plan_id = plan["planId"]

status, day = call("GET", "/adherence/today", session_a)
doses = [d for d in day["doses"] if d["planId"] == plan_id]
check(status == 200 and len(doses) == len(hours), f"E-02 lists {len(doses)} pending probe doses")
points_start = int(sql(f"select coalesce((select total_points from gamification_profiles where patient_id = '{PATIENT}'), 0)"))

# 1) Same dose, first confirmation, 2 sessions x 4 parallel requests each, repeated on 8 doses.
for n, dose in enumerate(doses[:8], 1):
    key = {"planId": plan_id, "scheduledFor": dose["scheduledFor"]}
    results = fire_together([(session_a if i % 2 == 0 else session_b, key) for i in range(8)])
    statuses = {s for s, _ in results}
    stamps = {(b["status"], b["confirmedAt"]) for s, b in results if s == 200}
    points = {b["totalPoints"] for s, b in results if s == 200}
    rows = sql(f"select count(*) from adherence_logs where plan_id = '{plan_id}' "
               f"and scheduled_for = timestamp '{dose['scheduledFor'].replace('Z', '')}'")
    check(statuses == {200} and len(stamps) == 1 and len(points) == 1 and rows == "1",
          f"round {n} ({dose['localTime']}): 8 simultaneous first confirmations -> statuses {sorted(statuses)}, "
          f"{len(stamps)} distinct result, points {sorted(points)}, {rows} DB row")

points_after_race = int(sql(f"select total_points from gamification_profiles where patient_id = '{PATIENT}'"))
check(points_after_race - points_start == 8 * 10, f"points grew by {points_after_race - points_start} (expected 80)")

# 2) Two DIFFERENT doses confirmed at the same instant from the two sessions: no lost update on points.
pair = doses[8:10]
results = fire_together([(session_a, {"planId": plan_id, "scheduledFor": pair[0]["scheduledFor"]}),
                         (session_b, {"planId": plan_id, "scheduledFor": pair[1]["scheduledFor"]})])
points_after_pair = int(sql(f"select total_points from gamification_profiles where patient_id = '{PATIENT}'"))
check([s for s, _ in results] == [200, 200] and points_after_pair - points_after_race == 20,
      f"two different doses at once -> {[s for s, _ in results]}, points +{points_after_pair - points_after_race} (expected +20)")

# 3) Doctor replaces the plan: early confirmations keep their original result; later old doses are closed.
first_key = {"planId": plan_id, "scheduledFor": doses[0]["scheduledFor"]}
_, original = call("POST", "/adherence/confirm", session_a, first_key)
status, replacement = call("POST", "/treatment-plans", doctor, {
    "consultationId": CONSULTATION, "medicationName": "Probe DBG-02 v2", "targetEye": "OD", "dropsPerDose": 1,
    "scheduleHours": [hours[-1]], "startDate": today, "endDate": (now.date() + timedelta(days=5)).isoformat(),
    "replacesPlanId": plan_id})
check(status == 201, f"doctor replaced the probe plan with {replacement.get('planId')}")
stopped = sql(f"select is_active, stopped_at is not null from treatment_plans where id = '{plan_id}'")
check(stopped == "f|t", f"old plan stopped in DB (is_active|has stopped_at = {stopped})")

results = fire_together([(session_a, first_key), (session_b, first_key)])
check(all(s == 200 and b["confirmedAt"] == original["confirmedAt"] and b["status"] == original["status"]
          for s, b in results), "parallel retries on the replaced plan return the original confirmation")
leftover = doses[10]
status, body = call("POST", "/adherence/confirm", session_b, {"planId": plan_id, "scheduledFor": leftover["scheduledFor"]})
check(status == 422 and body["code"] == "DOSE_WINDOW_CLOSED",
      f"unconfirmed dose of the stopped plan after its stop -> {status} {body.get('code')}")
status, day = call("GET", "/adherence/today", session_a)
probe_today = [(d["planId"] == plan_id, d["status"]) for d in day["doses"] if d["planId"] in (plan_id, replacement["planId"])]
check(probe_today == [(False, "PENDING")], f"E-02 now shows only the replacement dose: {probe_today}")

points_final = int(sql(f"select total_points from gamification_profiles where patient_id = '{PATIENT}'"))
check(points_final == points_after_pair, f"retries and rejected doses left points unchanged ({points_final})")
print("DB adherence rows for the probe plan:",
      sql(f"select count(*) || ' rows, ' || count(distinct scheduled_for) || ' distinct doses' from adherence_logs where plan_id = '{plan_id}'"))
print("DB profile:", sql(f"select current_streak, best_streak, total_points from gamification_profiles where patient_id = '{PATIENT}'"))
print("RESULT:", "ALL PASS" if not failures else f"{len(failures)} FAILURE(S)")
sys.exit(1 if failures else 0)
