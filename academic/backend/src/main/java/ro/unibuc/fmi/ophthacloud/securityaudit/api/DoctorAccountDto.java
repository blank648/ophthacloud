package ro.unibuc.fmi.ophthacloud.securityaudit.api;

import java.util.UUID;

public record DoctorAccountDto(UUID doctorId, String email, String fullName) {}
