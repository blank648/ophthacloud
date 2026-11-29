package ro.unibuc.fmi.ophthacloud.clinicalamsler.entity;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.util.UUID;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.dto.ConsultationDto;
import ro.unibuc.fmi.ophthacloud.clinicalamsler.dto.CreateConsultationRequest;
import ro.unibuc.fmi.ophthacloud.patientbooking.api.AppointmentSnapshotDto;

@Entity
@Table(name = "consultations")
public class ConsultationEntity {
    @Id
    private UUID id;
    @Column(nullable = false, unique = true)
    private UUID appointmentId;
    @Column(nullable = false, length = 16)
    private String vaOd;
    @Column(nullable = false, length = 16)
    private String vaOs;
    @Column(nullable = false, precision = 4, scale = 1)
    private BigDecimal iopOd;
    @Column(nullable = false, precision = 4, scale = 1)
    private BigDecimal iopOs;
    @Column(columnDefinition = "text")
    private String biomicroscopyNotes;
    @Column(nullable = false, length = 16)
    private String diagnosisIcd10;

    protected ConsultationEntity() {}

    public ConsultationEntity(CreateConsultationRequest request, String diagnosisIcd10) {
        this.id = UUID.randomUUID();
        this.appointmentId = request.appointmentId();
        this.vaOd = request.vaOd();
        this.vaOs = request.vaOs();
        this.iopOd = request.iopOd();
        this.iopOs = request.iopOs();
        this.biomicroscopyNotes = request.biomicroscopyNotes();
        this.diagnosisIcd10 = diagnosisIcd10;
    }

    public UUID getId() {
        return id;
    }

    public UUID getAppointmentId() {
        return appointmentId;
    }

    public ConsultationDto details(AppointmentSnapshotDto appointment) {
        return new ConsultationDto(id, appointmentId, appointment.patientId(), appointment.doctorId(),
                vaOd, vaOs, iopOd, iopOs, biomicroscopyNotes, diagnosisIcd10);
    }
}
