package com.scanny.service;

import com.scanny.dto.PropertyBroadcastDtos.*;
import com.scanny.entity.*;
import com.scanny.exception.ApiException;
import com.scanny.repository.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Service for property manager broadcasts to tenants.
 * 
 * <h3>Features</h3>
 * <ul>
 *   <li>Create broadcasts (immediate or scheduled)</li>
 *   <li>Target all tenants, specific units, or overdue tenants</li>
 *   <li>Multi-channel delivery (in-app, WhatsApp, Email)</li>
 *   <li>Read receipt tracking</li>
 *   <li>Delivery analytics</li>
 * </ul>
 */
@Service
public class PropertyBroadcastService {

    private static final Logger log = LoggerFactory.getLogger(PropertyBroadcastService.class);

    private final PropertyBroadcastRepository broadcastRepository;
    private final PropertyBroadcastReceiptRepository receiptRepository;
    private final RentPropertyRepository propertyRepository;
    private final RentTenantRepository tenantRepository;
    private final RentChargeRepository chargeRepository;
    private final WhatsAppNotificationService whatsAppService;

    public PropertyBroadcastService(
            PropertyBroadcastRepository broadcastRepository,
            PropertyBroadcastReceiptRepository receiptRepository,
            RentPropertyRepository propertyRepository,
            RentTenantRepository tenantRepository,
            RentChargeRepository chargeRepository,
            WhatsAppNotificationService whatsAppService
    ) {
        this.broadcastRepository = broadcastRepository;
        this.receiptRepository = receiptRepository;
        this.propertyRepository = propertyRepository;
        this.tenantRepository = tenantRepository;
        this.chargeRepository = chargeRepository;
        this.whatsAppService = whatsAppService;
    }

    // ── Manager: Create Broadcast ─────────────────────────────────────────────

    @Transactional
    public BroadcastResponse createBroadcast(String propertyId, CreateBroadcastRequest request, String createdBy) {
        return createBroadcastInternal(propertyId, request, createdBy, null);
    }

    /**
     * Automatic overdue reminder for one rent charge. Idempotent: returns {@code null}
     * when a reminder for this charge already exists.
     */
    @Transactional
    public BroadcastResponse createAutomatedBroadcast(
            String propertyId, CreateBroadcastRequest request, Long sourceChargeId) {
        if (sourceChargeId != null && broadcastRepository.existsBySourceChargeId(sourceChargeId)) {
            return null;
        }
        return createBroadcastInternal(propertyId, request, "system:auto-overdue", sourceChargeId);
    }

    private BroadcastResponse createBroadcastInternal(
            String propertyId, CreateBroadcastRequest request, String createdBy, Long sourceChargeId) {
        RentProperty property = propertyRepository.findById(propertyId)
                .orElseThrow(() -> new ApiException(404, "Property not found"));

        // Validation
        if (request.title() == null || request.title().isBlank()) {
            throw new ApiException(400, "Title is required");
        }
        if (request.body() == null || request.body().isBlank()) {
            throw new ApiException(400, "Message body is required");
        }

        String targetAudience = request.targetAudience() != null
                ? request.targetAudience().toUpperCase(Locale.ROOT)
                : "ALL";

        if ("UNIT_IDS".equals(targetAudience)) {
            if (request.targetUnitIds() == null || request.targetUnitIds().isEmpty()) {
                throw new ApiException(400, "Target unit IDs required when targeting specific units");
            }
        }

        PropertyBroadcast broadcast = new PropertyBroadcast();
        broadcast.setId("BCAST-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase());
        broadcast.setProperty(property);
        broadcast.setTitle(request.title().trim());
        broadcast.setBody(request.body().trim());
        broadcast.setPriority(normalizePriority(request.priority()));
        broadcast.setSendWhatsApp(request.sendWhatsApp());
        broadcast.setSendEmail(request.sendEmail());
        broadcast.setScheduledFor(request.scheduledFor());
        broadcast.setTargetAudience(targetAudience);
        broadcast.setCreatedBy(createdBy);
        broadcast.setSourceChargeId(sourceChargeId);

        if ("UNIT_IDS".equals(targetAudience)) {
            broadcast.setTargetUnits(String.join(",", request.targetUnitIds()));
        }

        broadcast = broadcastRepository.save(broadcast);

        // If scheduled for immediate delivery (scheduledFor is null or in the past)
        if (request.scheduledFor() == null || !request.scheduledFor().isAfter(Instant.now())) {
            sendBroadcast(broadcast);
        }

        return BroadcastResponse.from(broadcast);
    }

    // ── Manager: automatic reminder delivery status ───────────────────────────

    /**
     * Delivery state of the automatic overdue reminders for a property
     * (Notified → Delivered → Seen, or Failed). Newest reminder per charge.
     */
    @Transactional(readOnly = true)
    public List<DispatchStatusItem> listDispatchStatus(String propertyId) {
        Instant since = Instant.now().minus(java.time.Duration.ofDays(120));
        List<PropertyBroadcast> autos = broadcastRepository
                .findByProperty_IdAndSourceChargeIdIsNotNullAndCreatedAtAfterOrderByCreatedAtDesc(propertyId, since);

        java.util.Map<Long, DispatchStatusItem> byCharge = new java.util.LinkedHashMap<>();
        for (PropertyBroadcast b : autos) {
            if (byCharge.containsKey(b.getSourceChargeId())) continue; // newest first
            String unitId = b.getTargetUnits();
            List<PropertyBroadcastReceipt> receipts = receiptRepository.findByBroadcast_IdOrderBySentAtDesc(b.getId());
            String status;
            List<String> channels = new java.util.ArrayList<>();
            if (!receipts.isEmpty()) {
                PropertyBroadcastReceipt latest = receipts.get(0);
                // Only count WhatsApp when Meta actually accepted the message (it has a
                // message id or a delivery/read confirmation); dry-run sends don't count.
                String waStatus = latest.getWhatsappStatus();
                if (latest.getWhatsappMessageId() != null
                        || "DELIVERED".equals(waStatus) || "READ".equals(waStatus)) {
                    channels.add("WHATSAPP");
                }
                channels.add("IN_APP"); // the in-app copy is always created
            }
            if (receipts.isEmpty()) {
                status = b.getSentAt() == null ? "NOTIFIED" : "FAILED";
            } else {
                PropertyBroadcastReceipt r = receipts.get(0);
                String wa = r.getWhatsappStatus();
                if (r.getReadAt() != null || "READ".equals(wa)) {
                    status = "SEEN";
                } else if ("FAILED".equals(wa) || (r.getDeliveryError() != null && !r.getDeliveryError().isBlank())) {
                    status = "FAILED";
                } else if ("DELIVERED".equals(wa) || wa == null) {
                    status = "DELIVERED"; // in-app copy is in the tenant inbox right away
                } else {
                    status = "NOTIFIED"; // WhatsApp accepted it, not on the phone yet
                }
            }
            byCharge.put(b.getSourceChargeId(),
                    new DispatchStatusItem(unitId, b.getSourceChargeId(), b.getId(), status, channels, b.getSentAt()));
        }
        return List.copyOf(byCharge.values());
    }

    // ── Manager: List Broadcasts ──────────────────────────────────────────────

    @Transactional(readOnly = true)
    public BroadcastListResponse listBroadcasts(String propertyId) {
        List<PropertyBroadcast> broadcasts = broadcastRepository.findByProperty_IdOrderByCreatedAtDesc(propertyId);
        List<BroadcastResponse> responses = broadcasts.stream()
                .map(BroadcastResponse::from)
                .toList();
        return new BroadcastListResponse(responses, responses.size());
    }

    // ── Manager: Get Broadcast Details ────────────────────────────────────────

    @Transactional(readOnly = true)
    public BroadcastResponse getBroadcast(String broadcastId) {
        PropertyBroadcast broadcast = broadcastRepository.findById(broadcastId)
                .orElseThrow(() -> new ApiException(404, "Broadcast not found"));
        return BroadcastResponse.from(broadcast);
    }

    // ── Manager: Update Broadcast (before sending) ────────────────────────────

    @Transactional
    public BroadcastResponse updateBroadcast(String broadcastId, UpdateBroadcastRequest request) {
        PropertyBroadcast broadcast = broadcastRepository.findById(broadcastId)
                .orElseThrow(() -> new ApiException(404, "Broadcast not found"));

        if (broadcast.getSentAt() != null) {
            throw new ApiException(400, "Cannot update a broadcast that has already been sent");
        }

        if (request.title() != null) {
            broadcast.setTitle(request.title().trim());
        }
        if (request.body() != null) {
            broadcast.setBody(request.body().trim());
        }
        if (request.priority() != null) {
            broadcast.setPriority(normalizePriority(request.priority()));
        }
        broadcast.setSendWhatsApp(request.sendWhatsApp());
        broadcast.setSendEmail(request.sendEmail());
        broadcast.setScheduledFor(request.scheduledFor());
        broadcast.setUpdatedAt(Instant.now());

        broadcast = broadcastRepository.save(broadcast);
        return BroadcastResponse.from(broadcast);
    }

    // ── Manager: Cancel Broadcast ─────────────────────────────────────────────

    @Transactional
    public void cancelBroadcast(String broadcastId) {
        PropertyBroadcast broadcast = broadcastRepository.findById(broadcastId)
                .orElseThrow(() -> new ApiException(404, "Broadcast not found"));

        if (broadcast.getSentAt() != null) {
            throw new ApiException(400, "Cannot cancel a broadcast that has already been sent");
        }

        broadcast.setCancelled(true);
        broadcast.setUpdatedAt(Instant.now());
        broadcastRepository.save(broadcast);
    }

    // ── Manager: Get Broadcast Receipts ───────────────────────────────────────

    @Transactional(readOnly = true)
    public BroadcastReceiptsResponse getBroadcastReceipts(String broadcastId) {
        PropertyBroadcast broadcast = broadcastRepository.findById(broadcastId)
                .orElseThrow(() -> new ApiException(404, "Broadcast not found"));

        List<PropertyBroadcastReceipt> receipts = receiptRepository.findByBroadcast_IdOrderBySentAtDesc(broadcastId);
        List<BroadcastReceiptResponse> receiptResponses = receipts.stream()
                .map(BroadcastReceiptResponse::from)
                .toList();

        int totalRead = (int) receipts.stream().filter(r -> r.getReadAt() != null).count();
        double readRate = receipts.isEmpty() ? 0.0 : (double) totalRead / receipts.size();

        return new BroadcastReceiptsResponse(
                broadcastId,
                broadcast.getTitle(),
                receiptResponses,
                receipts.size(),
                totalRead,
                readRate
        );
    }

    // ── Manager: Get Broadcast Stats ──────────────────────────────────────────

    @Transactional(readOnly = true)
    public BroadcastStatsResponse getBroadcastStats(String propertyId) {
        List<PropertyBroadcast> broadcasts = broadcastRepository.findByProperty_IdOrderByCreatedAtDesc(propertyId);

        int totalBroadcasts = broadcasts.size();
        int sentBroadcasts = (int) broadcasts.stream().filter(b -> b.getSentAt() != null).count();
        int scheduledBroadcasts = (int) broadcasts.stream()
                .filter(b -> b.getSentAt() == null && b.getScheduledFor() != null && b.getScheduledFor().isAfter(Instant.now()))
                .count();
        int draftBroadcasts = totalBroadcasts - sentBroadcasts - scheduledBroadcasts;

        int totalRecipients = broadcasts.stream().mapToInt(PropertyBroadcast::getRecipientsCount).sum();
        int totalReads = broadcasts.stream().mapToInt(PropertyBroadcast::getReadCount).sum();
        double averageReadRate = totalRecipients > 0 ? (double) totalReads / totalRecipients : 0.0;

        return new BroadcastStatsResponse(
                totalBroadcasts,
                sentBroadcasts,
                scheduledBroadcasts,
                draftBroadcasts,
                totalRecipients,
                totalReads,
                averageReadRate
        );
    }

    // ── Tenant: List Broadcasts (Inbox) ───────────────────────────────────────

    @Transactional(readOnly = true)
    public TenantBroadcastListResponse listTenantBroadcasts(String tenantId) {
        return listTenantBroadcasts(tenantId, false);
    }

    /**
     * @param unreadOnly when true, only unread receipts — used by the tenant inbox
     *                   so messages vanish after reading (same idea as opening a notice).
     */
    @Transactional(readOnly = true)
    public TenantBroadcastListResponse listTenantBroadcasts(String tenantId, boolean unreadOnly) {
        List<PropertyBroadcastReceipt> receipts = unreadOnly
                ? receiptRepository.findUnreadByTenantIdOrderBySentAtDesc(tenantId)
                : receiptRepository.findByTenantIdOrderBySentAtDesc(tenantId);
        List<TenantBroadcastResponse> responses = receipts.stream()
                .map(TenantBroadcastResponse::from)
                .toList();

        int unreadCount = unreadOnly
                ? responses.size()
                : receiptRepository.countUnreadByTenant(tenantId);

        return new TenantBroadcastListResponse(responses, unreadCount);
    }

    // ── Tenant: Mark Broadcast as Read ────────────────────────────────────────

    @Transactional
    public void markBroadcastRead(String receiptId) {
        markBroadcastRead(receiptId, null);
    }

    /**
     * Mark a receipt read. When {@code tenantId} is provided, verifies ownership
     * so a pay-token caller cannot mark someone else's message.
     */
    @Transactional
    public void markBroadcastRead(String receiptId, String tenantId) {
        PropertyBroadcastReceipt receipt = loadOwnedReceipt(receiptId, tenantId);
        markSeen(receipt);
    }

    /**
     * Tenant dismissed the message: hides it from the inbox. Also counts as seen,
     * in case it was dismissed without the seen call having gone through.
     */
    @Transactional
    public void dismissBroadcast(String receiptId, String tenantId) {
        PropertyBroadcastReceipt receipt = loadOwnedReceipt(receiptId, tenantId);
        markSeen(receipt);
        if (receipt.getDismissedAt() == null) {
            receipt.setDismissedAt(Instant.now());
            receiptRepository.save(receipt);
        }
    }

    private PropertyBroadcastReceipt loadOwnedReceipt(String receiptId, String tenantId) {
        PropertyBroadcastReceipt receipt = receiptRepository.findById(receiptId)
                .orElseThrow(() -> new ApiException(404, "Broadcast not found"));

        if (tenantId != null && !tenantId.equals(receipt.getTenant().getId())) {
            throw new ApiException(403, "Broadcast does not belong to this tenant");
        }
        return receipt;
    }

    /** Stamp the receipt as seen (idempotent) and bump the broadcast's read count. */
    private void markSeen(PropertyBroadcastReceipt receipt) {
        if (receipt.getReadAt() == null) {
            receipt.setReadAt(Instant.now());
            receiptRepository.save(receipt);

            PropertyBroadcast broadcast = receipt.getBroadcast();
            broadcast.setReadCount(broadcast.getReadCount() + 1);
            broadcastRepository.save(broadcast);
        }
    }

    // ── Scheduled Task: Send Pending Broadcasts ───────────────────────────────

    @Transactional
    public void sendPendingBroadcasts() {
        List<PropertyBroadcast> pending = broadcastRepository.findPendingBroadcasts(Instant.now());
        log.info("Found {} pending broadcasts to send", pending.size());

        for (PropertyBroadcast broadcast : pending) {
            try {
                sendBroadcast(broadcast);
            } catch (Exception e) {
                log.error("Failed to send broadcast {}: {}", broadcast.getId(), e.getMessage(), e);
            }
        }
    }

    // ── Internal: Send Broadcast ──────────────────────────────────────────────

    private void sendBroadcast(PropertyBroadcast broadcast) {
        log.info("Sending broadcast {} to property {}", broadcast.getId(), broadcast.getProperty().getId());

        List<RentTenant> targetTenants = getTargetTenants(broadcast);
        log.info("Broadcast {} targets {} tenants", broadcast.getId(), targetTenants.size());

        int successCount = 0;
        for (RentTenant tenant : targetTenants) {
            try {
                sendToTenant(broadcast, tenant);
                successCount++;
            } catch (Exception e) {
                log.error("Failed to send broadcast {} to tenant {}: {}",
                        broadcast.getId(), tenant.getId(), e.getMessage());
            }
        }

        broadcast.setSentAt(Instant.now());
        broadcast.setRecipientsCount(successCount);
        broadcastRepository.save(broadcast);

        log.info("Broadcast {} sent successfully to {}/{} tenants",
                broadcast.getId(), successCount, targetTenants.size());
    }

    private void sendToTenant(PropertyBroadcast broadcast, RentTenant tenant) {
        // Create receipt (in-app delivery always happens)
        PropertyBroadcastReceipt receipt = new PropertyBroadcastReceipt();
        receipt.setId("RCPT-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase());
        receipt.setBroadcast(broadcast);
        receipt.setTenant(tenant);
        receipt.setDeliveryChannel("IN_APP");
        receiptRepository.save(receipt);

        // Send via WhatsApp if enabled
        if (broadcast.isSendWhatsApp() && tenant.getPhone() != null && !tenant.getPhone().isBlank()) {
            try {
                String wamid = sendWhatsAppBroadcast(broadcast, tenant);
                if (wamid == null || wamid.isBlank()) {
                    // WhatsApp is not wired/enabled (dry-run): nothing was sent, so do
                    // not record WhatsApp as a delivery channel — in-app only.
                    log.info("WhatsApp not live; broadcast {} delivered in-app only for tenant {}",
                            broadcast.getId(), tenant.getId());
                } else {
                    if (!"ok".equals(wamid)) {
                        receipt.setWhatsappMessageId(wamid);
                    }
                    receipt.setWhatsappStatus("SENT");
                    receipt.setDeliveryChannel("WHATSAPP");
                    receiptRepository.save(receipt);
                }
            } catch (Exception e) {
                log.warn("Failed to send WhatsApp broadcast to {}: {}", tenant.getPhone(), e.getMessage());
                receipt.setWhatsappStatus("FAILED");
                receipt.setDeliveryError("WhatsApp: " + e.getMessage());
                receiptRepository.save(receipt);
            }
        }

        // Send via Email if enabled
        if (broadcast.isSendEmail() && tenant.getEmail() != null && !tenant.getEmail().isBlank()) {
            try {
                sendEmailBroadcast(broadcast, tenant);
            } catch (Exception e) {
                log.warn("Failed to send email broadcast to {}: {}", tenant.getEmail(), e.getMessage());
                String error = receipt.getDeliveryError() != null
                        ? receipt.getDeliveryError() + "; Email: " + e.getMessage()
                        : "Email: " + e.getMessage();
                receipt.setDeliveryError(error);
                receiptRepository.save(receipt);
            }
        }
    }

    private List<RentTenant> getTargetTenants(PropertyBroadcast broadcast) {
        String targetAudience = broadcast.getTargetAudience();
        String propertyId = broadcast.getProperty().getId();

        return switch (targetAudience) {
            case "ALL" -> tenantRepository.findByUnit_Property_IdAndActiveTrue(propertyId);
            
            case "OVERDUE" -> {
                List<String> overdueTenantIds = chargeRepository
                        .findOverdueChargesByProperty(propertyId, Instant.now())
                        .stream()
                        .map(charge -> charge.getTenant().getId())
                        .distinct()
                        .collect(Collectors.toList());
                yield tenantRepository.findAllById(overdueTenantIds);
            }
            
            case "UNIT_IDS" -> {
                List<String> unitIds = List.of(broadcast.getTargetUnits().split(","));
                yield tenantRepository.findByUnit_IdInAndActiveTrue(unitIds);
            }
            
            default -> throw new ApiException(400, "Invalid target audience: " + targetAudience);
        };
    }

    /** @return Meta message id (wamid), or blank when WhatsApp is in dry-run. */
    private String sendWhatsAppBroadcast(PropertyBroadcast broadcast, RentTenant tenant) {
        String propertyName = broadcast.getProperty().getName();
        String unitNumber = tenant.getUnit() != null ? tenant.getUnit().getUnitNumber() : "";
        String title = broadcast.getTitle() != null ? broadcast.getTitle() : "Property notice";
        String body = broadcast.getBody() != null ? broadcast.getBody() : "";
        String preview = title + " | " + propertyName + " | Unit " + unitNumber;

        // Meta utility template params: name, property, unit, short message, link/cta.
        String tenantName = tenant.getName() != null && !tenant.getName().isBlank()
                ? tenant.getName().trim()
                : "there";
        String shortBody = body.length() > 120 ? body.substring(0, 117) + "…" : body;
        String payLink = tenant.getPayToken() != null && !tenant.getPayToken().isBlank()
                ? "pay/" + tenant.getPayToken()
                : "open Kode rent";

        String templateKey = "URGENT".equalsIgnoreCase(broadcast.getPriority())
                || title.toLowerCase(Locale.ROOT).contains("lease")
                ? (title.toLowerCase(Locale.ROOT).contains("lease")
                    ? com.scanny.crm.CrmWhatsAppTemplates.RENT_LEASE_EXPIRY
                    : com.scanny.crm.CrmWhatsAppTemplates.RENT_URGENT)
                : com.scanny.crm.CrmWhatsAppTemplates.RENT_URGENT;

        log.info("Sending WhatsApp broadcast template={} to {}: {}",
                templateKey, tenant.getPhone(), broadcast.getTitle());
        // Errors propagate so the receipt records FAILED + the reason.
        return whatsAppService.sendCrmTemplate(
                tenant.getPhone(),
                templateKey,
                List.of(tenantName, propertyName, unitNumber, shortBody, payLink),
                preview
        );
    }

    // ── WhatsApp status webhook (Meta Cloud API) ──────────────────────────────

    /**
     * Apply a Meta status update (sent / delivered / read / failed) to the receipt
     * created for that message id.
     */
    @Transactional
    public void applyWhatsAppStatus(String wamid, String status, Instant at, String error) {
        if (wamid == null || wamid.isBlank() || status == null) {
            return;
        }
        receiptRepository.findByWhatsappMessageId(wamid).ifPresent(receipt -> {
            String current = receipt.getWhatsappStatus();
            switch (status.toLowerCase(Locale.ROOT)) {
                case "sent" -> {
                    if (current == null) receipt.setWhatsappStatus("SENT");
                }
                case "delivered" -> {
                    if (!"READ".equals(current)) receipt.setWhatsappStatus("DELIVERED");
                    if (receipt.getWhatsappDeliveredAt() == null) receipt.setWhatsappDeliveredAt(at);
                }
                case "read" -> {
                    receipt.setWhatsappStatus("READ");
                    if (receipt.getWhatsappDeliveredAt() == null) receipt.setWhatsappDeliveredAt(at);
                    receipt.setWhatsappReadAt(at);
                }
                case "failed" -> {
                    receipt.setWhatsappStatus("FAILED");
                    receipt.setDeliveryError(error == null || error.isBlank()
                            ? "WhatsApp: delivery failed"
                            : "WhatsApp: " + error);
                }
                default -> { return; }
            }
            receiptRepository.save(receipt);
        });
    }

    private void sendEmailBroadcast(PropertyBroadcast broadcast, RentTenant tenant) {
        // TODO: Implement email sending via Spring Mail
        // Similar to QuickPaymentService.sendOwnerEmail()
        log.info("Sending email broadcast to {}: {}", tenant.getEmail(), broadcast.getTitle());
    }

    private String normalizePriority(String priority) {
        if (priority == null || priority.isBlank()) {
            return "INFO";
        }
        String normalized = priority.toUpperCase(Locale.ROOT);
        return switch (normalized) {
            case "INFO", "IMPORTANT", "URGENT" -> normalized;
            default -> "INFO";
        };
    }
}
