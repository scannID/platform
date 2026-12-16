package com.scanny.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.scanny.service.PropertyBroadcastService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;

/**
 * Meta WhatsApp Cloud API webhook.
 *
 * <p>Meta calls GET once to verify the callback URL, then POSTs status updates
 * (sent / delivered / read / failed) for every message we send. Subscribe the app to the
 * {@code messages} webhook field and point the callback at
 * {@code https://<host>/api/public/whatsapp/webhook}.
 *
 * <p>"read" only fires when the tenant has read receipts enabled in WhatsApp.
 */
@RestController
@RequestMapping("/api/public/whatsapp/webhook")
public class WhatsAppWebhookController {

    private static final Logger log = LoggerFactory.getLogger(WhatsAppWebhookController.class);

    private final PropertyBroadcastService broadcastService;
    private final ObjectMapper objectMapper;
    private final String verifyToken;
    private final String appSecret;

    public WhatsAppWebhookController(
            PropertyBroadcastService broadcastService,
            ObjectMapper objectMapper,
            @Value("${scanny.whatsapp.webhook-verify-token:}") String verifyToken,
            @Value("${scanny.whatsapp.app-secret:}") String appSecret) {
        this.broadcastService = broadcastService;
        this.objectMapper = objectMapper;
        this.verifyToken = verifyToken == null ? "" : verifyToken.trim();
        this.appSecret = appSecret == null ? "" : appSecret.trim();
    }

    /** Callback URL verification handshake. */
    @GetMapping
    public ResponseEntity<String> verify(
            @RequestParam(name = "hub.mode", required = false) String mode,
            @RequestParam(name = "hub.verify_token", required = false) String token,
            @RequestParam(name = "hub.challenge", required = false) String challenge) {
        if ("subscribe".equals(mode) && !verifyToken.isBlank() && verifyToken.equals(token) && challenge != null) {
            return ResponseEntity.ok(challenge);
        }
        return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
    }

    /** Status updates. Always answers 200 for valid signatures so Meta does not retry. */
    @PostMapping
    public ResponseEntity<Void> receive(
            @RequestBody String payload,
            @RequestHeader(value = "X-Hub-Signature-256", required = false) String signature) {
        if (!appSecret.isBlank() && !validSignature(payload, signature)) {
            log.warn("WhatsApp webhook rejected: bad signature");
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        try {
            JsonNode root = objectMapper.readTree(payload);
            for (JsonNode entry : root.path("entry")) {
                for (JsonNode change : entry.path("changes")) {
                    for (JsonNode st : change.path("value").path("statuses")) {
                        String wamid = st.path("id").asText("");
                        String status = st.path("status").asText("");
                        long epoch = st.path("timestamp").asLong(0);
                        Instant at = epoch > 0 ? Instant.ofEpochSecond(epoch) : Instant.now();
                        String error = st.path("errors").path(0).path("title").asText("");
                        broadcastService.applyWhatsAppStatus(wamid, status, at, error);
                    }
                }
            }
        } catch (Exception ex) {
            log.warn("WhatsApp webhook parse failed: {}", ex.toString());
        }
        return ResponseEntity.ok().build();
    }

    private boolean validSignature(String payload, String header) {
        if (header == null || !header.startsWith("sha256=")) {
            return false;
        }
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(appSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            String expected = HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
            return MessageDigest.isEqual(
                    expected.getBytes(StandardCharsets.UTF_8),
                    header.substring(7).getBytes(StandardCharsets.UTF_8));
        } catch (Exception ex) {
            return false;
        }
    }
}
