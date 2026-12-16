package com.scanny.entity;

import jakarta.persistence.*;
import java.time.Instant;

/**
 * Tracks which tenants received and read each broadcast.
 * One row per broadcast per tenant.
 */
@Entity
@Table(
    name = "property_broadcast_receipts",
    indexes = {
        @Index(name = "idx_broadcast_receipts_broadcast", columnList = "broadcast_id"),
        @Index(name = "idx_broadcast_receipts_tenant", columnList = "tenant_id"),
        @Index(name = "idx_broadcast_receipts_read", columnList = "broadcast_id,read_at")
    },
    uniqueConstraints = {
        @UniqueConstraint(name = "uk_broadcast_tenant", columnNames = {"broadcast_id", "tenant_id"})
    }
)
public class PropertyBroadcastReceipt {

    @Id
    @Column(length = 36)
    private String id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "broadcast_id", nullable = false)
    private PropertyBroadcast broadcast;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "tenant_id", nullable = false)
    private RentTenant tenant;

    /** When this tenant received the broadcast (via any channel). */
    @Column(name = "sent_at", nullable = false)
    private Instant sentAt = Instant.now();

    /** When the tenant read/viewed the broadcast in-app (null = not read). */
    @Column(name = "read_at")
    private Instant readAt;

    /** When the tenant dismissed the message from their inbox (null = still shown). */
    @Column(name = "dismissed_at")
    private Instant dismissedAt;

    /** Delivery channel used: IN_APP, WHATSAPP, EMAIL. */
    @Column(name = "delivery_channel", nullable = false, length = 32)
    private String deliveryChannel = "IN_APP";

    /** If delivery failed (WhatsApp/Email), store the error. */
    @Column(name = "delivery_error", length = 500)
    private String deliveryError;

    /** Meta message id (wamid) returned when the WhatsApp template was accepted. */
    @Column(name = "whatsapp_message_id", length = 128)
    private String whatsappMessageId;

    /** SENT, DELIVERED, READ or FAILED — updated from Meta status webhooks. */
    @Column(name = "whatsapp_status", length = 16)
    private String whatsappStatus;

    @Column(name = "whatsapp_delivered_at")
    private Instant whatsappDeliveredAt;

    @Column(name = "whatsapp_read_at")
    private Instant whatsappReadAt;

    // ── Getters / setters ───────────────────────────────────────────────────

    public String getWhatsappMessageId() { return whatsappMessageId; }
    public void setWhatsappMessageId(String whatsappMessageId) { this.whatsappMessageId = whatsappMessageId; }

    public String getWhatsappStatus() { return whatsappStatus; }
    public void setWhatsappStatus(String whatsappStatus) { this.whatsappStatus = whatsappStatus; }

    public Instant getWhatsappDeliveredAt() { return whatsappDeliveredAt; }
    public void setWhatsappDeliveredAt(Instant whatsappDeliveredAt) { this.whatsappDeliveredAt = whatsappDeliveredAt; }

    public Instant getWhatsappReadAt() { return whatsappReadAt; }
    public void setWhatsappReadAt(Instant whatsappReadAt) { this.whatsappReadAt = whatsappReadAt; }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public PropertyBroadcast getBroadcast() { return broadcast; }
    public void setBroadcast(PropertyBroadcast broadcast) { this.broadcast = broadcast; }

    public RentTenant getTenant() { return tenant; }
    public void setTenant(RentTenant tenant) { this.tenant = tenant; }

    public Instant getSentAt() { return sentAt; }
    public void setSentAt(Instant sentAt) { this.sentAt = sentAt; }

    public Instant getReadAt() { return readAt; }
    public void setReadAt(Instant readAt) { this.readAt = readAt; }

    public Instant getDismissedAt() { return dismissedAt; }
    public void setDismissedAt(Instant dismissedAt) { this.dismissedAt = dismissedAt; }

    public String getDeliveryChannel() { return deliveryChannel; }
    public void setDeliveryChannel(String deliveryChannel) { this.deliveryChannel = deliveryChannel; }

    public String getDeliveryError() { return deliveryError; }
    public void setDeliveryError(String deliveryError) { this.deliveryError = deliveryError; }
}
