package ro.unibuc.fmi.ophthacloud.patientbooking.repository;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.Optional;
import ro.unibuc.fmi.ophthacloud.patientbooking.dto.PatientSummary;
import java.util.UUID;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.UserAccountInfo;
import ro.unibuc.fmi.ophthacloud.patientbooking.entity.PatientEntity;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.repository.*;
import jakarta.persistence.LockModeType;

public interface PatientRepository extends JpaRepository<PatientEntity, UUID> {
    Optional<PatientEntity> findByUserId(UUID userId);
    boolean existsByCnp(String cnp);
    boolean existsByIdAndMedicalConsentAtIsNotNull(UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<PatientEntity> findLockedById(UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<PatientEntity> findLockedByUserId(UUID userId);

    String SEARCH = """
            from patients p
            where (cast(:doctor as uuid) is null or exists
                (select 1 from appointments a where a.patient_id = p.id and a.doctor_id = :doctor))
              and (cast(:q as text) is null or p.phone = :q
                or (cast(:phonePrefix as text) is not null and
                    regexp_replace(translate(p.phone, ' +()-', ''), '^(40|0)(?=7)', '') like :phonePrefix)
                or (length(:q) = 13 and p.cnp = cast(:q as char(13)))
                or lower(p.last_name || ' ' || p.first_name) like lower(:pattern) escape '!')
            """;

    @Query(value = """
            select p.id as "patientId", p.user_id as "userId", p.cnp, p.last_name as "lastName", p.first_name as "firstName",
                   p.phone, p.birth_date as "birthDate", p.sex,
                   p.contact_email as "contactEmail", p.medical_consent_at as "medicalConsentAt"
            """ + SEARCH + " order by p.last_name, p.first_name, p.id",
            countQuery = "select count(*) " + SEARCH, nativeQuery = true)
    Page<SearchResult> search(UUID doctor, String q, String pattern, String phonePrefix, Pageable pageable);

    interface SearchResult {
        UUID getPatientId();
        UUID getUserId();
        String getCnp();
        String getLastName();
        String getFirstName();
        String getPhone();
        LocalDate getBirthDate();
        String getSex();
        String getContactEmail();
        Timestamp getMedicalConsentAt();

        default PatientSummary summary(UserAccountInfo account) {
            var consentAt = getMedicalConsentAt();
            return new PatientSummary(getPatientId(), getCnp(), getLastName(), getFirstName(),
                    getPhone(), getBirthDate(), getSex(), account == null ? getContactEmail() : account.email(),
                    account != null && account.active(), getUserId() != null, consentAt != null,
                    consentAt == null ? null : consentAt.toInstant());
        }
    }
}
