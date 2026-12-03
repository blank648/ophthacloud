package ro.unibuc.fmi.ophthacloud.gamification.controller;

import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;
import ro.unibuc.fmi.ophthacloud.gamification.dto.*;
import ro.unibuc.fmi.ophthacloud.gamification.service.AdherenceService;

@RestController
@RequestMapping("/api/adherence")
public class AdherenceController {
    private final AdherenceService adherence;

    public AdherenceController(AdherenceService adherence) {
        this.adherence = adherence;
    }

    @GetMapping("/today")
    public TodayAdherenceResponse today() {
        return adherence.today();
    }

    @PostMapping("/confirm")
    public ConfirmDoseResponse confirm(@Valid @RequestBody ConfirmDoseRequest request) {
        return adherence.confirm(request);
    }

    @GetMapping("/{patientId}/summary")
    public AdherenceSummaryResponse summary(@PathVariable UUID patientId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return adherence.summary(patientId, from, to, page, size);
    }
}
