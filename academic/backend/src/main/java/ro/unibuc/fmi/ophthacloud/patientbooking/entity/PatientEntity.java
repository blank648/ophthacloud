package ro.unibuc.fmi.ophthacloud.patientbooking.entity;

import jakarta.persistence.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.dto.CreatePatientRequest;
import ro.unibuc.fmi.ophthacloud.patientbooking.dto.PatientSummary;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.UserAccountInfo;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@DynamicUpdate
@Table(name = "patients")
public class PatientEntity {
    @Id
    private UUID id;
    @Column(name = "user_id", nullable = false, unique = true)
    private UUID userId;
    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(nullable = false, length = 13, unique = true)
    private String cnp;
    @Column(nullable = false, length = 80)
    private String lastName;
    @Column(nullable = false, length = 80)
    private String firstName;
    @Column(length = 20)
    private String phone;
    @Column(nullable = false)
    private LocalDate birthDate;
    @Column(nullable = false, length = 16)
    private String sex;
    @Column(nullable = false, precision = 2, scale = 1)
    private BigDecimal uiFontScale;
    @Column(nullable = false)
    private boolean highContrast;

    public UUID getId() {
        return id;
    }

    public BigDecimal getUiFontScale() {
        return uiFontScale;
    }

    public boolean isHighContrast() {
        return highContrast;
    }

    public void updatePreferences(BigDecimal scale, boolean contrast) {
        this.uiFontScale = scale;
        this.highContrast = contrast;
    }

    public PatientEntity() {}

    public PatientEntity(UUID userId, CreatePatientRequest request) {
        this.id = UUID.randomUUID();
        this.userId = userId;
        this.cnp = request.cnp();
        this.lastName = request.lastName().trim();
        this.firstName = request.firstName().trim();
        this.phone = request.phone() == null ? null : request.phone().trim();
        this.birthDate = request.birthDate();
        this.sex = request.sex();
        this.uiFontScale = new BigDecimal("1.0");
    }

    public UUID getUserId() {
        return userId;
    }

    public PatientSummary summary(UserAccountInfo account) {
        return new PatientSummary(id, cnp, lastName, firstName, phone, birthDate, sex, account.email(), account.active());
    }
}
