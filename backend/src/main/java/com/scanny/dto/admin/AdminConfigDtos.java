package com.scanny.dto.admin;

import java.util.Map;

public class AdminConfigDtos {

    public record ConfigSectionResponse(
        String section,
        Map<String, Object> config,
        String updatedAt,
        String updatedBy
    ) {}

    public record AllConfigsResponse(
        Map<String, Map<String, Object>> configs
    ) {}

    public record UpdateConfigRequest(
        Map<String, Object> config
    ) {}

    public record ConfigAccessStatus(
        boolean passwordSet,
        boolean superAdmin,
        boolean unlocked
    ) {}

    public record ConfigUnlockResponse(
        String token,
        String expiresAt
    ) {}

    public record ConfigPasswordRequest(
        String currentPassword,
        String password
    ) {}

    public record ActionResult(
        boolean success,
        String action,
        String message,
        Map<String, Object> details
    ) {}
}
