package com.scanny.rent.notification;

import com.scanny.crm.CrmWhatsAppTemplates;
import com.scanny.crm.SmsCrmOutboundChannel;
import com.scanny.service.WhatsAppNotificationService;
import com.scanny.util.PhoneUtils;
import java.util.List;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

/**
 * Real rent notification delivery: WhatsApp Meta templates + Africa's Talking SMS.
 *
 * <p>Replaces {@link LogOnlyNotificationSender} as the primary {@link NotificationSender}.
 * Failures are returned as {@link NotificationSendResult#failed} so schedulers leave
 * {@code sentAt} null and can retry on the next pass.
 */
@Primary
@Component
public class ChannelNotificationSender implements NotificationSender {

    private static final Logger log = LoggerFactory.getLogger(ChannelNotificationSender.class);
    private static final int LOG_BODY_LIMIT = 200;

    private final WhatsAppNotificationService whatsAppNotificationService;
    private final SmsCrmOutboundChannel smsChannel;

    public ChannelNotificationSender(
            WhatsAppNotificationService whatsAppNotificationService,
            SmsCrmOutboundChannel smsChannel) {
        this.whatsAppNotificationService = whatsAppNotificationService;
        this.smsChannel = smsChannel;
    }

    @Override
    public NotificationSendResult send(String channel, String recipient, String subject,
                     String body, String referenceId) {
        String ch = channel == null ? "" : channel.trim().toUpperCase(Locale.ROOT);
        String phone = PhoneUtils.normalize(recipient);
        String preview = truncate(body);
        String subj = subject != null ? subject : "";

        return switch (ch) {
            case "WHATSAPP" -> sendWhatsApp(phone, subj, body, preview, referenceId);
            case "SMS" -> sendSms(phone, subj, body, preview, referenceId);
            default -> {
                log.info(
                        "[RentNotif] SKIP unsupported channel={} recipient={} ref={}",
                        channel, phone, referenceId);
                yield NotificationSendResult.skipped("unsupported channel: " + channel);
            }
        };
    }

    private NotificationSendResult sendWhatsApp(
            String phone, String subject, String body, String preview, String referenceId) {
        if (phone.isBlank()) {
            log.warn("[RentNotif] WhatsApp skipped — blank phone ref={}", referenceId);
            return NotificationSendResult.failed("blank phone");
        }
        String templateKey = resolveWhatsAppTemplate(subject, referenceId);
        List<String> params = List.of(
                "there",
                truncate(subject, 40),
                truncate(body != null ? body : preview, 80),
                truncate(referenceId != null ? referenceId : "Kode", 40),
                "open Kode rent"
        );
        try {
            String id = whatsAppNotificationService.sendCrmTemplate(
                    phone, templateKey, params, preview);
            log.info("[RentNotif] WhatsApp sent ref={} template={} providerId={}",
                    referenceId, templateKey, id);
            return NotificationSendResult.sent();
        } catch (Exception ex) {
            log.warn("[RentNotif] WhatsApp failed ref={} err={}", referenceId, ex.getMessage());
            return NotificationSendResult.failed(ex.getMessage());
        }
    }

    private NotificationSendResult sendSms(
            String phone, String subject, String body, String preview, String referenceId) {
        if (phone.isBlank()) {
            log.warn("[RentNotif] SMS skipped — blank phone ref={}", referenceId);
            return NotificationSendResult.failed("blank phone");
        }
        String text = (subject != null && !subject.isBlank())
                ? subject + "\n" + (body != null ? body : "")
                : (body != null ? body : preview);
        try {
            var result = smsChannel.sendTemplate(
                    phone,
                    "rent_notice",
                    List.of(truncate(text, 320)),
                    preview
            );
            log.info("[RentNotif] SMS result={} ref={} providerId={}",
                    result.status(), referenceId, result.providerRef());
            String status = result.status() != null ? result.status().toUpperCase(Locale.ROOT) : "";
            if (status.contains("FAIL")) {
                return NotificationSendResult.failed(status.isBlank() ? "SMS failed" : status);
            }
            if ("SKIPPED".equals(status)) {
                return NotificationSendResult.skipped(result.detail());
            }
            return NotificationSendResult.sent();
        } catch (Exception ex) {
            log.warn("[RentNotif] SMS failed ref={} err={}", referenceId, ex.getMessage());
            return NotificationSendResult.failed(ex.getMessage());
        }
    }

    private static String resolveWhatsAppTemplate(String subject, String referenceId) {
        String hay = ((subject != null ? subject : "") + " " + (referenceId != null ? referenceId : ""))
                .toLowerCase(Locale.ROOT);
        if (hay.contains("lease") || hay.contains("notice") || hay.contains("vacate")) {
            return CrmWhatsAppTemplates.RENT_LEASE_EXPIRY;
        }
        return CrmWhatsAppTemplates.RENT_URGENT;
    }

    private static String truncate(String value) {
        if (value == null) return "";
        return value.length() > LOG_BODY_LIMIT ? value.substring(0, LOG_BODY_LIMIT) + "…" : value;
    }

    private static String truncate(String value, int max) {
        if (value == null) return "";
        String t = value.trim();
        return t.length() > max ? t.substring(0, max) : t;
    }
}
