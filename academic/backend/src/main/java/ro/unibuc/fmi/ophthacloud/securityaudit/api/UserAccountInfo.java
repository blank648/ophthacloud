package ro.unibuc.fmi.ophthacloud.securityaudit.api;

import java.util.UUID;

public record UserAccountInfo(UUID userId, String email, boolean active) {}
