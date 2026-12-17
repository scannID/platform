package com.scanny.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.scanny.dto.admin.AdminConfigDtos;
import com.scanny.entity.AdminUser;
import com.scanny.entity.PlatformConfig;
import com.scanny.exception.ApiException;
import com.scanny.repository.AdminUserRepository;
import com.scanny.repository.PlatformConfigRepository;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Server-side gate for the admin Configs page.
 *
 * <p>The super admin sets a config password (stored only as a BCrypt hash in
 * {@code platform_configs}, section {@code config-access}, which is deliberately NOT part of
 * {@link AdminConfigService#SECTIONS} so it is never returned by the configs API). Any admin with
 * {@code VIEW_CONFIGS} unlocks the Configs page by presenting that password and receives a
 * short-lived, in-memory unlock token bound to their Keycloak subject. Every
 * {@code /api/admin/configs/**} endpoint (except {@code /access/**}) requires that token.
 */
@Service
public class ConfigAccessService {

    public static final String UNLOCK_HEADER = "X-Config-Unlock";

    private static final String SECTION = "config-access";
    private static final int MIN_PASSWORD_LENGTH = 8;
    private static final int MAX_PASSWORD_LENGTH = 72; // BCrypt limit
    private static final long UNLOCK_TTL_SECONDS = 30 * 60;
    private static final int MAX_FAILED_ATTEMPTS = 5;
    private static final long LOCKOUT_SECONDS = 60;

    private record Session(String subject, Instant expiresAt) {}

    private static final class Attempts {
        int failed;
        Instant lockedUntil;
    }

    private final PlatformConfigRepository platformConfigRepository;
    private final AdminUserRepository adminUserRepository;
    private final PasswordEncoder passwordEncoder;
    private final ObjectMapper objectMapper;
    private final AuditService auditService;

    private final SecureRandom random = new SecureRandom();
    private final Map<String, Session> sessions = new ConcurrentHashMap<>();
    private final Map<String, Attempts> attempts = new ConcurrentHashMap<>();

    public ConfigAccessService(
            PlatformConfigRepository platformConfigRepository,
            AdminUserRepository adminUserRepository,
            PasswordEncoder passwordEncoder,
            ObjectMapper objectMapper,
            AuditService auditService) {
        this.platformConfigRepository = platformConfigRepository;
        this.adminUserRepository = adminUserRepository;
        this.passwordEncoder = passwordEncoder;
        this.objectMapper = objectMapper;
        this.auditService = auditService;
    }

    // ── Status ────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public AdminConfigDtos.ConfigAccessStatus status(Jwt jwt, String unlockToken) {
        String subject = subject(jwt);
        return new AdminConfigDtos.ConfigAccessStatus(
                readHash() != null,
                isSuperAdmin(subject),
                isUnlocked(subject, unlockToken));
    }

    // ── Set / change password (super admin only) ──────────────────────────────

    /** First-time setup. Rejected once a password exists (use {@link #changePassword}). */
    public AdminConfigDtos.ConfigUnlockResponse setupPassword(Jwt jwt, String newPassword) {
        String subject = subject(jwt);
        requireSuperAdmin(subject);
        if (readHash() != null) {
            throw new ApiException(409, "A config password is already set. Use change password instead.");
        }
        validateNewPassword(newPassword);
        storeHash(passwordEncoder.encode(newPassword), actor(jwt));
        auditService.success("CONFIG_PASSWORD_SET", "config_access", SECTION, Map.of("by", actor(jwt)));
        return issueToken(subject);
    }

    /** Change the password; requires the current one. Invalidates every existing unlock. */
    public AdminConfigDtos.ConfigUnlockResponse changePassword(Jwt jwt, String currentPassword, String newPassword) {
        String subject = subject(jwt);
        requireSuperAdmin(subject);
        verifyOrFail(subject, currentPassword);
        validateNewPassword(newPassword);
        storeHash(passwordEncoder.encode(newPassword), actor(jwt));
        sessions.clear();
        auditService.success("CONFIG_PASSWORD_CHANGED", "config_access", SECTION, Map.of("by", actor(jwt)));
        return issueToken(subject);
    }

    // ── Unlock ────────────────────────────────────────────────────────────────

    public AdminConfigDtos.ConfigUnlockResponse unlock(Jwt jwt, String password) {
        String subject = subject(jwt);
        if (readHash() == null) {
            throw new ApiException(409,
                    "No config password has been set yet. Ask the super admin to set it.");
        }
        verifyOrFail(subject, password);
        auditService.success("CONFIG_UNLOCKED", "config_access", SECTION, Map.of("by", actor(jwt)));
        return issueToken(subject);
    }

    public void lock(Jwt jwt, String unlockToken) {
        if (unlockToken != null) {
            Session s = sessions.get(unlockToken);
            if (s != null && s.subject().equals(subject(jwt))) {
                sessions.remove(unlockToken);
            }
        }
    }

    // ── Enforcement ───────────────────────────────────────────────────────────

    /** Throws 403 unless the caller presents a valid, unexpired unlock token issued to them. */
    public void requireUnlocked(Jwt jwt, String unlockToken) {
        if (!isUnlocked(subject(jwt), unlockToken)) {
            throw new ApiException(403, "Configs are locked. Enter the config password to continue.");
        }
    }

    // ── Internals ─────────────────────────────────────────────────────────────

    private boolean isUnlocked(String subject, String token) {
        if (token == null || token.isBlank()) return false;
        Session s = sessions.get(token);
        if (s == null) return false;
        if (s.expiresAt().isBefore(Instant.now())) {
            sessions.remove(token);
            return false;
        }
        return s.subject().equals(subject);
    }

    private AdminConfigDtos.ConfigUnlockResponse issueToken(String subject) {
        purgeExpired();
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant expires = Instant.now().plusSeconds(UNLOCK_TTL_SECONDS);
        sessions.put(token, new Session(subject, expires));
        return new AdminConfigDtos.ConfigUnlockResponse(token, expires.toString());
    }

    private void purgeExpired() {
        Instant now = Instant.now();
        sessions.entrySet().removeIf(e -> e.getValue().expiresAt().isBefore(now));
    }

    private void verifyOrFail(String subject, String password) {
        Attempts a = attempts.computeIfAbsent(subject, k -> new Attempts());
        synchronized (a) {
            Instant now = Instant.now();
            if (a.lockedUntil != null && a.lockedUntil.isAfter(now)) {
                throw new ApiException(429, "Too many attempts. Wait a minute and try again.");
            }
            String hash = readHash();
            boolean ok = hash != null && password != null && !password.isEmpty()
                    && passwordEncoder.matches(password, hash);
            if (!ok) {
                a.failed++;
                if (a.failed >= MAX_FAILED_ATTEMPTS) {
                    a.failed = 0;
                    a.lockedUntil = now.plusSeconds(LOCKOUT_SECONDS);
                }
                auditService.record("CONFIG_UNLOCK_FAILED", "config_access", SECTION, "FAILURE",
                        Map.of("subject", subject));
                throw new ApiException(403, "Incorrect config password.");
            }
            a.failed = 0;
            a.lockedUntil = null;
        }
    }

    private void validateNewPassword(String password) {
        if (password == null || password.length() < MIN_PASSWORD_LENGTH) {
            throw new ApiException(400, "Password must be at least " + MIN_PASSWORD_LENGTH + " characters.");
        }
        if (password.length() > MAX_PASSWORD_LENGTH) {
            throw new ApiException(400, "Password must be at most " + MAX_PASSWORD_LENGTH + " characters.");
        }
    }

    private void requireSuperAdmin(String subject) {
        if (!isSuperAdmin(subject)) {
            throw new ApiException(403, "Only the super admin can set the config password.");
        }
    }

    private boolean isSuperAdmin(String subject) {
        try {
            return adminUserRepository.findByKeycloakUserId(UUID.fromString(subject))
                    .map(AdminUser::isSuperAdmin)
                    .orElse(false);
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private String subject(Jwt jwt) {
        if (jwt == null || jwt.getSubject() == null) {
            throw new ApiException(401, "Authentication required.");
        }
        return jwt.getSubject();
    }

    private String actor(Jwt jwt) {
        String email = jwt.getClaimAsString("email");
        return email != null ? email : jwt.getSubject();
    }

    private String readHash() {
        PlatformConfig stored = platformConfigRepository.findById(SECTION).orElse(null);
        if (stored == null || stored.getPayload() == null) return null;
        try {
            Map<String, Object> map = objectMapper.readValue(stored.getPayload(), new TypeReference<>() {});
            Object h = map.get("hash");
            return h instanceof String s && !s.isBlank() ? s : null;
        } catch (Exception e) {
            return null;
        }
    }

    private void storeHash(String hash, String updatedBy) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("hash", hash);
        PlatformConfig entity = platformConfigRepository.findById(SECTION).orElseGet(PlatformConfig::new);
        entity.setSection(SECTION);
        try {
            entity.setPayload(objectMapper.writeValueAsString(payload));
        } catch (Exception e) {
            throw new ApiException(500, "Failed to store config password.");
        }
        entity.setUpdatedBy(updatedBy);
        platformConfigRepository.save(entity);
    }
}
