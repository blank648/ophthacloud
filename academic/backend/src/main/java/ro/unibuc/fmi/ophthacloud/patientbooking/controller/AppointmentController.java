package ro.unibuc.fmi.ophthacloud.patientbooking.controller;

import jakarta.validation.Valid;
import java.time.Instant;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.dto.*;
import ro.unibuc.fmi.ophthacloud.patientbooking.service.AppointmentService;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.*;

@RestController
@RequestMapping("/api")
public class AppointmentController {
    private final AppointmentService appointments;
    private final UserAccountService accounts;

    public AppointmentController(AppointmentService appointments, UserAccountService accounts) {
        this.appointments = appointments;
        this.accounts = accounts;
    }

    @GetMapping("/doctors")
    @PreAuthorize("hasAnyRole('RECEPTIONIST','PATIENT','DOCTOR')")
    public List<DoctorAccountDto> doctors() {
        return accounts.findActiveDoctors();
    }

    @GetMapping("/appointments")
    public List<AppointmentSummary> list(@RequestParam(required = false) UUID doctorId,
            @RequestParam(required = false) UUID patientId, @RequestParam(required = false) Instant from,
            @RequestParam(required = false) Instant to) {
        return appointments.list(doctorId, patientId, from, to);
    }

    @PostMapping("/appointments")
    @ResponseStatus(HttpStatus.CREATED)
    public CreateAppointmentResponse book(@RequestBody @Valid CreateAppointmentRequest request) {
        return appointments.book(request);
    }
}
