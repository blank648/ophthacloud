package ro.unibuc.fmi.ophthacloud.securityaudit.api;

import java.util.UUID;

public record CreatedUserAccount(UUID userId, String email, String temporaryPassword) {}
