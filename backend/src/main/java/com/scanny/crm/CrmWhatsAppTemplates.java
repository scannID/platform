package com.scanny.crm;

import java.util.Locale;
import java.util.Map;

/**
 * Logical CRM WhatsApp template keys and aliases used by messaging services.
 * Meta Cloud API template names are resolved from config; these keys stay stable in code.
 */
public final class CrmWhatsAppTemplates {

    public static final String WELCOME = "welcome";
    public static final String FEEDBACK = "feedback";
    public static final String UNUSED_OFFER = "unused_offer";
    public static final String WINBACK = "winback";
    public static final String CAMPAIGN = "campaign";
    public static final String HISTORY_OTP = "history_otp";
    /** Rent overdue / urgent dispatch / manager broadcast. */
    public static final String RENT_URGENT = "rent_urgent";
    /** Lease ending soon / notice to vacate. */
    public static final String RENT_LEASE_EXPIRY = "rent_lease_expiry";

    private static final Map<String, String> ALIASES = Map.ofEntries(
            Map.entry("welcome", WELCOME),
            Map.entry("crm_welcome", WELCOME),
            Map.entry("feedback", FEEDBACK),
            Map.entry("crm_feedback", FEEDBACK),
            Map.entry("unused_offer", UNUSED_OFFER),
            Map.entry("crm_unused_offer", UNUSED_OFFER),
            Map.entry("winback", WINBACK),
            Map.entry("crm_winback", WINBACK),
            Map.entry("campaign", CAMPAIGN),
            Map.entry("crm_campaign", CAMPAIGN),
            Map.entry("history_otp", HISTORY_OTP),
            Map.entry("crm_history_otp", HISTORY_OTP),
            Map.entry("rent_urgent", RENT_URGENT),
            Map.entry("rent_overdue", RENT_URGENT),
            Map.entry("rent_broadcast", RENT_URGENT),
            Map.entry("rent_lease_expiry", RENT_LEASE_EXPIRY),
            Map.entry("rent_lease", RENT_LEASE_EXPIRY),
            Map.entry("lease_end", RENT_LEASE_EXPIRY)
    );

    private CrmWhatsAppTemplates() {
    }

    public static String normalizeKey(String templateKeyOrAlias) {
        if (templateKeyOrAlias == null || templateKeyOrAlias.isBlank()) {
            return WELCOME;
        }
        String key = templateKeyOrAlias.trim().toLowerCase(Locale.ROOT);
        return ALIASES.getOrDefault(key, key);
    }
}
