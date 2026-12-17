package com.scanny.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.scanny.entity.PlatformConfig;
import com.scanny.repository.PlatformConfigRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;

/**
 * Platform-wide public viewing settings (property QR "pay to view vacant units" flow).
 * Stored in the admin "viewings" config section — editable only from the admin console Configs page.
 */
@Service
public class ViewingConfigService {

    private static final Logger log = LoggerFactory.getLogger(ViewingConfigService.class);
    public static final String SECTION = "viewings";
    public static final long DEFAULT_FEE_UGX = 5000;

    public record ViewingConfig(long feeUgx, boolean paused) {}

    private final PlatformConfigRepository platformConfigRepository;
    private final ObjectMapper objectMapper;

    public ViewingConfigService(PlatformConfigRepository platformConfigRepository, ObjectMapper objectMapper) {
        this.platformConfigRepository = platformConfigRepository;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public ViewingConfig read() {
        PlatformConfig stored = platformConfigRepository.findById(SECTION).orElse(null);
        if (stored == null || stored.getPayload() == null) {
            return new ViewingConfig(DEFAULT_FEE_UGX, false);
        }
        try {
            Map<String, Object> map = objectMapper.readValue(stored.getPayload(), new TypeReference<>() {});
            long fee = longVal(map.get("viewingFeeUgx"), DEFAULT_FEE_UGX);
            if (fee <= 0) fee = DEFAULT_FEE_UGX;
            boolean paused = Boolean.parseBoolean(String.valueOf(map.get("viewingsPaused")));
            return new ViewingConfig(fee, paused);
        } catch (Exception ex) {
            log.warn("Could not parse viewings config, using defaults: {}", ex.getMessage());
            return new ViewingConfig(DEFAULT_FEE_UGX, false);
        }
    }

    private static long longVal(Object raw, long fallback) {
        if (raw instanceof Number n) return n.longValue();
        if (raw == null) return fallback;
        try {
            return Long.parseLong(String.valueOf(raw).trim());
        } catch (NumberFormatException e) {
            return fallback;
        }
    }
}
