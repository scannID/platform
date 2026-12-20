package com.scanny.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.scanny.entity.Merchant;
import com.scanny.entity.PlatformConfig;
import com.scanny.payment.config.FeeProperties;
import com.scanny.payment.model.FeeSplit;
import com.scanny.repository.MerchantRepository;
import com.scanny.repository.PlatformConfigRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.UUID;

@Service
public class FeeService {

    private static final Logger log = LoggerFactory.getLogger(FeeService.class);
    private static final String PAYMENTS_CONFIG_SECTION = "payments";
    private static final String ORDER_SERVICE_FEE_KEY = "orderServiceFeeUgx";

    private final FeeProperties feeProperties;
    private final MerchantRepository merchantRepository;
    private final PlatformConfigRepository platformConfigRepository;
    private final ObjectMapper objectMapper;

    public FeeService(
            FeeProperties feeProperties,
            MerchantRepository merchantRepository,
            PlatformConfigRepository platformConfigRepository,
            ObjectMapper objectMapper
    ) {
        this.feeProperties = feeProperties;
        this.merchantRepository = merchantRepository;
        this.platformConfigRepository = platformConfigRepository;
        this.objectMapper = objectMapper;
    }

    /**
     * Flat service fee charged per order (in UGX). Reads live from Admin Configs
     * ({@code payments.orderServiceFeeUgx}) and falls back to {@link FeeProperties}.
     */
    public int serviceFeeUgx() {
        int fallback = feeProperties.getServiceFeeUgx();
        PlatformConfig stored = platformConfigRepository.findById(PAYMENTS_CONFIG_SECTION).orElse(null);
        if (stored == null || stored.getPayload() == null) {
            return fallback;
        }
        try {
            Map<String, Object> map = objectMapper.readValue(stored.getPayload(), new TypeReference<>() {});
            Object raw = map.get(ORDER_SERVICE_FEE_KEY);
            if (raw instanceof Number n) {
                return Math.max(0, n.intValue());
            }
            if (raw != null) {
                return Math.max(0, Integer.parseInt(String.valueOf(raw).trim()));
            }
            return fallback;
        } catch (Exception ex) {
            log.warn("Could not parse payments.{} config, using fallback {}: {}",
                    ORDER_SERVICE_FEE_KEY, fallback, ex.getMessage());
            return fallback;
        }
    }

    public double psoPercent() {
        return feeProperties.getPsoPercent();
    }

    /** Simple split using global PSO percent and no merchant commission. */
    public FeeSplit split(int subtotal) {
        return FeeSplit.of(subtotal, serviceFeeUgx(), feeProperties.getPsoPercent(), 0);
    }

    /** Split with an explicit service fee override and no merchant commission. */
    public FeeSplit split(int subtotal, int serviceFee) {
        return FeeSplit.of(subtotal, serviceFee, feeProperties.getPsoPercent(), 0);
    }

    /**
     * Merchant-aware split. Looks up the merchant by UUID string, reads their
     * {@code serviceFeeMerchantPercent}, and applies it to the service-fee split.
     * Falls back to 0 (platform keeps full fee) when the merchant is not found.
     */
    public FeeSplit split(int subtotal, String merchantId) {
        int merchantCommissionPct = resolveMerchantCommission(merchantId);
        return FeeSplit.of(
                subtotal,
                serviceFeeUgx(),
                feeProperties.getPsoPercent(),
                merchantCommissionPct
        );
    }

    // ── private helpers ───────────────────────────────────────────────────────

    private int resolveMerchantCommission(String merchantId) {
        if (merchantId == null || merchantId.isBlank()) {
            return 0;
        }
        try {
            return merchantRepository.findById(UUID.fromString(merchantId))
                    .map(Merchant::getServiceFeeMerchantPercent)
                    .orElse(0);
        } catch (IllegalArgumentException ex) {
            return 0;
        }
    }
}
