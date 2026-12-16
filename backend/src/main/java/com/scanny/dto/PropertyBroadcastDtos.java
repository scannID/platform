package com.scanny.dto;

import com.scanny.entity.PropertyBroadcast;
import com.scanny.entity.PropertyBroadcastReceipt;
import com.scanny.entity.RentTenant;

import java.time.Instant;
import java.util.List;

public class PropertyBroadcastDtos {

    // ── Request DTOs ──────────────────────────────────────────────────────────

    public record CreateBroadcastRequest(
        String title,
        String body,
        String priority,              // INFO, IMPORTANT, URGENT
        boolean sendWhatsApp,
        boolean sendEmail,
        Instant scheduledFor,         // null = send immediately
        String targetAudience,        // ALL, OVERDUE, UNIT_IDS
        List<String> targetUnitIds    // Required if targetAudience = UNIT_IDS
    ) {}

    public record UpdateBroadcastRequest(
        String title,
        String body,
        String priority,
        boolean sendWhatsApp,
        boolean sendEmail,
        Instant scheduledFor
    ) {}

    // ── Response DTOs ─────────────────────────────────────────────────────────

    public record BroadcastResponse(
        String id,
        String propertyId,
        String title,
        String body,
        String priority,
        boolean sendWhatsApp,
        boolean sendEmail,
        Instant scheduledFor,
        Instant sentAt,
        String targetAudience,
        List<String> targetUnitIds,
        int recipientsCount,
        int readCount,
        double readRate,              // readCount / recipientsCount (0-1)
        boolean cancelled,
        String createdBy,
        Instant createdAt,
        Instant updatedAt,
        String status                 // DRAFT, SCHEDULED, SENT, CANCELLED
    ) {
        public static BroadcastResponse from(PropertyBroadcast b) {
            String status = b.isCancelled() ? "CANCELLED"
                : b.getSentAt() != null ? "SENT"
                : b.getScheduledFor() != null && b.getScheduledFor().isAfter(Instant.now()) ? "SCHEDULED"
                : "DRAFT";

            double readRate = b.getRecipientsCount() > 0
                ? (double) b.getReadCount() / b.getRecipientsCount()
                : 0.0;

            List<String> unitIds = b.getTargetUnits() != null && !b.getTargetUnits().isBlank()
                ? List.of(b.getTargetUnits().split(","))
                : List.of();

            return new BroadcastResponse(
                b.getId(),
                b.getProperty().getId(),
                b.getTitle(),
                b.getBody(),
                b.getPriority(),
                b.isSendWhatsApp(),
                b.isSendEmail(),
                b.getScheduledFor(),
                b.getSentAt(),
                b.getTargetAudience(),
                unitIds,
                b.getRecipientsCount(),
                b.getReadCount(),
                readRate,
                b.isCancelled(),
                b.getCreatedBy(),
                b.getCreatedAt(),
                b.getUpdatedAt(),
                status
            );
        }
    }

    public record BroadcastListResponse(
        List<BroadcastResponse> broadcasts,
        int total
    ) {}

    public record BroadcastStatsResponse(
        int totalBroadcasts,
        int sentBroadcasts,
        int scheduledBroadcasts,
        int draftBroadcasts,
        int totalRecipients,
        int totalReads,
        double averageReadRate
    ) {}

    public record TenantBroadcastResponse(
        String id,
        String title,
        String body,
        String priority,
        Instant sentAt,
        Instant readAt,
        boolean read,
        String propertyName
    ) {
        public static TenantBroadcastResponse from(PropertyBroadcastReceipt receipt) {
            PropertyBroadcast b = receipt.getBroadcast();
            return new TenantBroadcastResponse(
                receipt.getId(),
                b.getTitle(),
                b.getBody(),
                b.getPriority(),
                receipt.getSentAt(),
                receipt.getReadAt(),
                receipt.getReadAt() != null,
                b.getProperty().getName()
            );
        }
    }

    public record TenantBroadcastListResponse(
        List<TenantBroadcastResponse> broadcasts,
        int unreadCount
    ) {}

    public record BroadcastReceiptResponse(
        String id,
        String tenantId,
        String tenantName,
        String unitNumber,
        Instant sentAt,
        Instant readAt,
        boolean read,
        String deliveryChannel,
        String deliveryError,
        String whatsappStatus,        // SENT, DELIVERED, READ, FAILED (null = not sent via WhatsApp)
        Instant whatsappDeliveredAt,
        Instant whatsappReadAt
    ) {
        public static BroadcastReceiptResponse from(PropertyBroadcastReceipt receipt) {
            RentTenant tenant = receipt.getTenant();
            return new BroadcastReceiptResponse(
                receipt.getId(),
                tenant.getId(),
                tenant.getName(),
                tenant.getUnit().getUnitNumber(),
                receipt.getSentAt(),
                receipt.getReadAt(),
                receipt.getReadAt() != null,
                receipt.getDeliveryChannel(),
                receipt.getDeliveryError(),
                receipt.getWhatsappStatus(),
                receipt.getWhatsappDeliveredAt(),
                receipt.getWhatsappReadAt()
            );
        }
    }

    public record BroadcastReceiptsResponse(
        String broadcastId,
        String broadcastTitle,
        List<BroadcastReceiptResponse> receipts,
        int totalSent,
        int totalRead,
        double readRate
    ) {}

    /** Delivery state of the automatic overdue reminder for one rent charge. */
    public record DispatchStatusItem(
        String unitId,
        Long chargeId,
        String broadcastId,
        /** NOTIFIED | DELIVERED | SEEN | FAILED */
        String status,
        /** Delivery channels used: WHATSAPP and/or IN_APP (empty until a receipt exists). */
        List<String> channels,
        Instant sentAt
    ) {}
}
