package com.scanny.crm;

import com.scanny.util.PhoneUtils;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * SMS channel — stub by default; live mode uses Africa's Talking Messaging API.
 *
 * <p>Go live: {@code CRM_SMS_MODE=live}, set {@code AFRICAS_TALKING_USERNAME} +
 * {@code CRM_SMS_API_KEY} (Africa's Talking API key). Optional sender ID via
 * {@code AFRICAS_TALKING_SENDER_ID}.
 */
@Component
public class SmsCrmOutboundChannel implements CrmOutboundChannel {

    private static final Logger log = LoggerFactory.getLogger(SmsCrmOutboundChannel.class);
    private static final String DEFAULT_GATEWAY = "https://api.africastalking.com/version1/messaging";

    private final String mode;
    private final boolean enabled;
    private final String gatewayUrl;
    private final String apiKey;
    private final String username;
    private final String senderId;
    private final RestClient restClient;

    public SmsCrmOutboundChannel(
            @Value("${scanny.crm.sms.mode:stub}") String mode,
            @Value("${scanny.crm.sms.enabled:true}") boolean enabled,
            @Value("${scanny.crm.sms.gateway-url:}") String gatewayUrl,
            @Value("${scanny.crm.sms.api-key:}") String apiKey,
            @Value("${scanny.crm.sms.username:}") String username,
            @Value("${scanny.crm.sms.sender-id:}") String senderId
    ) {
        this.mode = mode == null || mode.isBlank() ? "stub" : mode.trim();
        this.enabled = enabled;
        this.gatewayUrl = (gatewayUrl == null || gatewayUrl.isBlank()) ? DEFAULT_GATEWAY : gatewayUrl.trim();
        this.apiKey = apiKey != null ? apiKey.trim() : "";
        this.username = username != null ? username.trim() : "";
        this.senderId = senderId != null ? senderId.trim() : "";
        this.restClient = RestClient.create();
    }

    @Override
    public String id() {
        return "SMS";
    }

    @Override
    public boolean isAvailable() {
        if (!enabled) {
            return false;
        }
        if (isStubMode()) {
            return true;
        }
        return !apiKey.isBlank() && !username.isBlank();
    }

    public boolean isStubMode() {
        return !"live".equalsIgnoreCase(mode);
    }

    @Override
    public SendResult sendTemplate(String toPhone, String templateKey, List<String> bodyParams, String bodyPreview) {
        String key = CrmWhatsAppTemplates.normalizeKey(templateKey);
        if (!enabled) {
            return SendResult.skipped("SMS disabled");
        }
        String message = bodyPreview != null && !bodyPreview.isBlank()
                ? bodyPreview
                : (bodyParams != null && !bodyParams.isEmpty() ? String.join(" ", bodyParams) : "");
        if (isStubMode()) {
            String ref = "SMS-STUB-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
            log.info("SMS STUB to={} key={} ref={} body={}", toPhone, key, ref, truncate(message, 160));
            return SendResult.sent(ref);
        }
        return sendLive(toPhone, key, bodyParams, message);
    }

    /**
     * Africa's Talking Messaging API — form POST with apiKey header.
     */
    protected SendResult sendLive(String toPhone, String templateKey, List<String> bodyParams, String bodyPreview) {
        String phone = PhoneUtils.normalize(toPhone);
        if (phone.isBlank()) {
            return SendResult.skipped("Missing phone");
        }
        if (!isAvailable()) {
            log.warn("SMS live mode but credentials incomplete — to={} key={}", phone, templateKey);
            return SendResult.skipped("SMS live credentials not configured");
        }

        String message = bodyPreview != null && !bodyPreview.isBlank()
                ? bodyPreview
                : (bodyParams != null && !bodyParams.isEmpty() ? String.join(" ", bodyParams) : "");
        if (message.isBlank()) {
            return SendResult.skipped("Empty SMS body");
        }

        // Africa's Talking expects international format without '+', e.g. 2567...
        String atPhone = phone.startsWith("+") ? phone.substring(1) : phone;

        try {
            StringBuilder form = new StringBuilder();
            form.append("username=").append(enc(username));
            form.append("&to=").append(enc(atPhone));
            form.append("&message=").append(enc(truncate(message, 480)));
            if (!senderId.isBlank()) {
                form.append("&from=").append(enc(senderId));
            }

            String response = restClient.post()
                    .uri(URI.create(gatewayUrl))
                    .header("apiKey", apiKey)
                    .header(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(form.toString())
                    .retrieve()
                    .body(String.class);

            String ref = extractMessageId(response);
            log.info("SMS Africa's Talking OK to={} key={} ref={} response={}",
                    phone, templateKey, ref, truncate(response, 200));
            return SendResult.sent(ref.isBlank() ? "AT-OK" : ref);
        } catch (org.springframework.web.client.RestClientResponseException ex) {
            String err = "HTTP " + ex.getStatusCode().value() + " — " + ex.getResponseBodyAsString();
            log.warn("SMS Africa's Talking FAILED to={} key={} {}", phone, templateKey, err);
            return SendResult.skipped("SMS send failed: " + ex.getStatusCode().value());
        } catch (Exception ex) {
            log.warn("SMS Africa's Talking FAILED to={} key={} {}", phone, templateKey, ex.toString());
            return SendResult.skipped("SMS send failed: " + ex.getMessage());
        }
    }

    private static String enc(String value) {
        return URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8);
    }

    private static String truncate(String value, int max) {
        if (value == null) return "";
        return value.length() > max ? value.substring(0, max) : value;
    }

    /** Best-effort parse of Africa's Talking JSON messageId. */
    private static String extractMessageId(String response) {
        if (response == null || response.isBlank()) return "";
        // "messageId":"ATXid_..."
        int idx = response.indexOf("\"messageId\"");
        if (idx < 0) return "";
        int colon = response.indexOf(':', idx);
        int q1 = response.indexOf('"', colon + 1);
        int q2 = response.indexOf('"', q1 + 1);
        if (q1 < 0 || q2 < 0) return "";
        return response.substring(q1 + 1, q2);
    }
}
