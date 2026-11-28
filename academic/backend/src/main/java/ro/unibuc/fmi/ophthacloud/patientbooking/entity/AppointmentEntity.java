package ro.unibuc.fmi.ophthacloud.patientbooking.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.*;

@Entity
@Table(name = "appointments")
public class AppointmentEntity {
    @Id
    private UUID id;
    @Column(nullable = false)
    private UUID patientId;
    @Column(nullable = false)
    private UUID doctorId;
    @JdbcTypeCode(SqlTypes.TIMESTAMP)
    @Column(nullable = false)
    private Instant scheduledAt;
    @Column(nullable = false)
    private int durationMin;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private AppointmentStatus status;
    private UUID appliedVoucherId;

    protected AppointmentEntity() {}

    public AppointmentEntity(UUID patientId, UUID doctorId, Instant scheduledAt, int durationMin) {
        this.id = UUID.randomUUID();
        this.patientId = patientId;
        this.doctorId = doctorId;
        this.scheduledAt = scheduledAt;
        this.durationMin = durationMin;
        this.status = AppointmentStatus.SCHEDULED;
    }

    public AppointmentSnapshotDto snapshot() {
        return new AppointmentSnapshotDto(id, patientId, doctorId, scheduledAt, durationMin, status);
    }

    public void complete() {
        status = AppointmentStatus.COMPLETED;
    }
}
