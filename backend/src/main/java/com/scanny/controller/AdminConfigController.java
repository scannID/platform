package com.scanny.controller;

import com.scanny.dto.admin.AdminConfigDtos;
import com.scanny.service.AdminConfigService;
import com.scanny.service.ConfigAccessService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Admin Configs API. Every endpoint except {@code /access/**} requires a valid
 * {@code X-Config-Unlock} token (see {@link ConfigAccessService}); the super admin sets the
 * config password and admins with VIEW_CONFIGS unlock with it.
 */
@RestController
@RequestMapping("/api/admin/configs")
public class AdminConfigController {

    private static final String UNLOCK = ConfigAccessService.UNLOCK_HEADER;

    private final AdminConfigService adminConfigService;
    private final ConfigAccessService accessService;

    public AdminConfigController(AdminConfigService adminConfigService, ConfigAccessService accessService) {
        this.adminConfigService = adminConfigService;
        this.accessService = accessService;
    }

    // ── Access gate ───────────────────────────────────────────────────────────

    @GetMapping("/access/status")
    public AdminConfigDtos.ConfigAccessStatus accessStatus(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = UNLOCK, required = false) String unlock) {
        return accessService.status(jwt, unlock);
    }

    @PostMapping("/access/unlock")
    public AdminConfigDtos.ConfigUnlockResponse unlock(
            @AuthenticationPrincipal Jwt jwt,
            @RequestBody AdminConfigDtos.ConfigPasswordRequest body) {
        return accessService.unlock(jwt, body.password());
    }

    @PostMapping("/access/lock")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void lock(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = UNLOCK, required = false) String unlock) {
        accessService.lock(jwt, unlock);
    }

    /** Super admin only. First-time setup of the config password. */
    @PostMapping("/access/setup")
    public AdminConfigDtos.ConfigUnlockResponse setupPassword(
            @AuthenticationPrincipal Jwt jwt,
            @RequestBody AdminConfigDtos.ConfigPasswordRequest body) {
        return accessService.setupPassword(jwt, body.password());
    }

    /** Super admin only. Requires the current password. */
    @PostMapping("/access/change")
    public AdminConfigDtos.ConfigUnlockResponse changePassword(
            @AuthenticationPrincipal Jwt jwt,
            @RequestBody AdminConfigDtos.ConfigPasswordRequest body) {
        return accessService.changePassword(jwt, body.currentPassword(), body.password());
    }

    // ── Configs (all gated) ───────────────────────────────────────────────────

    @GetMapping
    public AdminConfigDtos.AllConfigsResponse getAllConfigs(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = UNLOCK, required = false) String unlock) {
        accessService.requireUnlocked(jwt, unlock);
        return adminConfigService.getAllConfigs();
    }

    @GetMapping("/{section}")
    public AdminConfigDtos.ConfigSectionResponse getSection(
            @PathVariable String section,
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = UNLOCK, required = false) String unlock) {
        accessService.requireUnlocked(jwt, unlock);
        return adminConfigService.getSectionConfig(section);
    }

    @PutMapping("/{section}")
    public AdminConfigDtos.ConfigSectionResponse updateSection(
        @PathVariable String section,
        @RequestBody AdminConfigDtos.UpdateConfigRequest request,
        @AuthenticationPrincipal Jwt jwt,
        @RequestHeader(value = UNLOCK, required = false) String unlock
    ) {
        accessService.requireUnlocked(jwt, unlock);
        return adminConfigService.updateSection(section, request.config(), updatedBy(jwt));
    }

    @PostMapping("/actions/{action}")
    @ResponseStatus(HttpStatus.OK)
    public AdminConfigDtos.ActionResult runAction(
            @PathVariable String action,
            @RequestBody(required = false) Map<String, String> body,
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = UNLOCK, required = false) String unlock) {
        accessService.requireUnlocked(jwt, unlock);
        String password = body != null ? body.get("password") : null;
        return adminConfigService.runAction(action, password);
    }

    /** GET current system busy state — used by the admin UI toggle. */
    @GetMapping("/system-busy")
    public AdminConfigDtos.ActionResult getSystemBusy(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = UNLOCK, required = false) String unlock) {
        accessService.requireUnlocked(jwt, unlock);
        return adminConfigService.getSystemBusyStatus();
    }

    /** POST to enable/disable system busy mode with an optional message body. */
    @PostMapping("/system-busy")
    public AdminConfigDtos.ActionResult setSystemBusy(
        @RequestBody(required = false) Map<String, Object> body,
        @AuthenticationPrincipal Jwt jwt,
        @RequestHeader(value = UNLOCK, required = false) String unlock
    ) {
        accessService.requireUnlocked(jwt, unlock);
        boolean enable = body != null && Boolean.TRUE.equals(body.get("busyMode"));
        if (enable) {
            String msg = body.get("pauseMessage") instanceof String s ? s : null;
            return adminConfigService.enableSystemBusy(msg);
        }
        return adminConfigService.disableSystemBusy();
    }

    @PutMapping
    public AdminConfigDtos.AllConfigsResponse updateMany(
        @RequestBody Map<String, Map<String, Object>> body,
        @AuthenticationPrincipal Jwt jwt,
        @RequestHeader(value = UNLOCK, required = false) String unlock
    ) {
        accessService.requireUnlocked(jwt, unlock);
        String updatedBy = updatedBy(jwt);
        if (body != null) {
            for (Map.Entry<String, Map<String, Object>> entry : body.entrySet()) {
                adminConfigService.updateSection(entry.getKey(), entry.getValue(), updatedBy);
            }
        }
        return adminConfigService.getAllConfigs();
    }

    private static String updatedBy(Jwt jwt) {
        return jwt != null
            ? (jwt.getClaimAsString("email") != null ? jwt.getClaimAsString("email") : jwt.getSubject())
            : "admin";
    }
}
