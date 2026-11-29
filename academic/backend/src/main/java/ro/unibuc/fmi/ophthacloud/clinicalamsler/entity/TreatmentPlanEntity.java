package ro.unibuc.fmi.ophthacloud.clinicalamsler.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.api.TargetEye;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.api.TreatmentPlanSnapshotDto;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.dto.CreateTreatmentPlanRequest;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.dto.TreatmentPlanDto;

@Entity
@Table(name = "treatment_plans")
public class TreatmentPlanEntity {
    @Id
    private UUID id;
    @Column(nullable = false)
    private UUID consultationId;
    @Column(nullable = false)
    private UUID patientId;
    @Column(nullable = false, length = 120)
    private String medicationName;
    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(nullable = false, length = 2)
    private TargetEye targetEye;
    @Column(nullable = false)
    private int dropsPerDose;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private List<String> scheduleHours;
    @Column(nullable = false)
    private LocalDate startDate;
    @Column(nullable = false)
    private LocalDate endDate;
    @JdbcTypeCode(SqlTypes.TIMESTAMP)
    @Column(nullable = false)
    private Instant activatedAt;
    @JdbcTypeCode(SqlTypes.TIMESTAMP)
    private Instant stoppedAt;
    @Column(name = "is_active", nullable = false)
    private boolean active;

    protected TreatmentPlanEntity() {}

    public TreatmentPlanEntity(CreateTreatmentPlanRequest request, UUID patientId, List<String> hours, Instant now) {
        this.id = UUID.randomUUID();
        this.consultationId = request.consultationId();
        this.patientId = patientId;
        this.medicationName = request.medicationName();
        this.targetEye = request.targetEye();
        this.dropsPerDose = request.dropsPerDose();
        this.scheduleHours = List.copyOf(hours);
        this.startDate = request.startDate();
        this.endDate = request.endDate();
        this.activatedAt = now;
        this.active = true;
    }

    public UUID getId() {
        return id;
    }

    public boolean isActive() {
        return active;
    }

    public void stop(Instant now) {
        active = false;
        stoppedAt = now;
    }

    public TreatmentPlanDto details() {
        return new TreatmentPlanDto(id, consultationId, patientId, medicationName, targetEye, dropsPerDose,
                List.copyOf(scheduleHours), startDate, endDate, activatedAt, stoppedAt, active);
    }

    public TreatmentPlanSnapshotDto snapshot() {
        return new TreatmentPlanSnapshotDto(id, patientId, medicationName, targetEye, dropsPerDose,
                scheduleHours, startDate, endDate, activatedAt, stoppedAt, active);
    }
}
