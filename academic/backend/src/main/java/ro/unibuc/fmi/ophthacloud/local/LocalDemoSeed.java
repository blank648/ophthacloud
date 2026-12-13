package ro.unibuc.fmi.ophthacloud.local;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@Profile("local")
class LocalDemoSeed implements ApplicationRunner {
    private final JdbcTemplate jdbc;
    private final PasswordEncoder passwords;
    private final Clock clock;

    LocalDemoSeed(JdbcTemplate jdbc, PasswordEncoder passwords, Clock clock) {
        this.jdbc = jdbc;
        this.passwords = passwords;
        this.clock = clock;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        var hash = passwords.encode("OphthaDemo!2026#19");
        var patientUser = UUID.fromString("60000000-0000-4000-8000-000000000019");
        account(patientUser, "pacient.demo@ophthacloud.ro", "PATIENT", hash);
        account(UUID.fromString("70000000-0000-4000-8000-000000000019"), "receptie.demo@ophthacloud.ro", "RECEPTIONIST", hash);
        account(UUID.fromString("30000000-0000-4000-8000-000000000019"), "dr.popescu@ophthacloud.ro", "DOCTOR", hash);
        jdbc.update("""
                INSERT INTO patients (id, user_id, cnp, last_name, first_name, birth_date, sex)
                VALUES ('20000000-0000-4000-8000-000000000019', ?, '1850515400018', 'Demo', 'Pacient', DATE '1985-05-15', 'M')
                ON CONFLICT (id) DO NOTHING
                """, patientUser);
        jdbc.update("""
                UPDATE patients SET phone = '+40722000019'
                WHERE id = '20000000-0000-4000-8000-000000000019' AND phone IS NULL
                """);
        jdbc.update("""
                UPDATE patients
                SET medical_consent_at = COALESCE(medical_consent_at, (NOW() AT TIME ZONE 'UTC') - INTERVAL '2 hours'),
                    medical_consent_by = '70000000-0000-4000-8000-000000000019'
                WHERE id = '20000000-0000-4000-8000-000000000019' AND medical_consent_at IS NULL
                """);
        seedClinicalHistory();
    }

    private void seedClinicalHistory() {
        var today = LocalDate.now(clock);
        var midnightUtc = today.atStartOfDay(clock.getZone()).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime();
        jdbc.update("""
                INSERT INTO appointments (id, patient_id, doctor_id, scheduled_at, status)
                VALUES ('40000000-0000-4000-8000-000000000019', '20000000-0000-4000-8000-000000000019',
                        '30000000-0000-4000-8000-000000000019', (NOW() AT TIME ZONE 'UTC') - INTERVAL '1 hour', 'COMPLETED')
                ON CONFLICT (id) DO NOTHING
                """);
        jdbc.update("""
                INSERT INTO consultations (id, appointment_id, va_od, va_os, iop_od, iop_os, biomicroscopy_notes, diagnosis_icd10)
                VALUES ('50000000-0000-4000-8000-000000000019', '40000000-0000-4000-8000-000000000019',
                        '0.8 cc', '0.9 cc', 19.5, 18.0, 'Segment anterior liniștit, cornee transparentă, cameră anterioară de profunzime medie.', 'H40.1')
                ON CONFLICT (id) DO NOTHING
                """);
        jdbc.update("""
                INSERT INTO treatment_plans (id, consultation_id, patient_id, medication_name, target_eye, drops_per_dose,
                                             schedule_hours, start_date, end_date, activated_at, is_active)
                VALUES ('10000000-0000-4000-8000-000000000019', '50000000-0000-4000-8000-000000000019',
                        '20000000-0000-4000-8000-000000000019', 'Timolol 0.5%', 'AO', 1, '["10:00","20:00"]', ?, ?, ?, true)
                ON CONFLICT (id) DO NOTHING
                """, today, today.plusDays(30), midnightUtc);
    }

    private void account(UUID id, String email, String role, String hash) {
        jdbc.update("""
                INSERT INTO users (id, email, password_hash, role) VALUES (?, ?, ?, ?)
                ON CONFLICT (id) DO NOTHING
                """, id, email, hash, role);
    }
}
