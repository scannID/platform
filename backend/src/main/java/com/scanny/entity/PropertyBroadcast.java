package com.scanny.entity;

import jakarta.persistence.*;
import java.time.Instant;

/**
 * A broadcast message from a property manager to all tenants in a property.
 * 
 * <p>Unlike {@link Announcement} (business → customers), this is for
 * property managers → tenants communication (e.g., maintenance notices,
 * policy changes, event announcements).
 * 
 * <h3>Use Cases</h3>
 * <ul>
 *   <li>Water/power outage notices</li>
 *   <li>Maintenance schedules</li>
 *   <li>Policy updates (rent payment methods, rules changes)</li>
 *   <li>Community events</li>
 *   <li>Emergency notifications</li>
 * </ul>
 * 
 * <h3>Delivery</h3>
 * <ul>
 *   <li>In-app notifications (read receipts tracked)</li>
 *   <li>WhatsApp messages (if enabled)</li>
 *   <li>Email (if enabled and tenant has email)</li>
 * </ul>
 */
@Entity
@Table(name = "property_broadcasts")
public class PropertyBroadcast {

    @Id
    @Column(length = 36)
    private String id;

    /** The property this broadcast belongs to. */
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "property_id", nullable = false)
    private RentProperty property;

    /** Broadcast title/subject. */
    @Column(nullable = false, length = 255)
    private String title;

    /** Full message body (supports plain text or markdown). */
    @Column(columnDefinition = "TEXT", nullable = false)
    private String body;

    /**
     * Broadcast priority level.
     * <ul>
     *   <li>{@code INFO} — General information</li>
     *   <li>{@code IMPORTANT} — Important updates (highlighted)</li>
     *   <li>{@code URGENT} — Urgent matters (push notification)</li>
     * </ul>
     */
    @Column(nullable = false, length = 16)
    private String priority = "INFO";

    /** Delivery channels: in-app always enabled. */
    @Column(name = "send_whatsapp", nullable = false)
    private boolean sendWhatsApp = false;

    @Column(name = "send_email", nullable = false)
    private boolean sendEmail = false;

    /**
     * Scheduled send time. If null, send immediately.
     * If future, the message will be sent by a scheduler.
     */
    @Column(name = "scheduled_for")
    private Instant scheduledFor;

    /** When the broadcast was actually sent (null = not yet sent). */
    @Column(name = "sent_at")
    private Instant sentAt;

    /**
     * Target audience filter.
     * <ul>
     *   <li>{@code ALL} — All active tenants</li>
     *   <li>{@code OVERDUE} — Only tenants with overdue charges</li>
     *   <li>{@code UNIT_IDS} — Specific units (stored in targetUnits)</li>
     * </ul>
     */
    @Column(name = "target_audience", nullable = false, length = 32)
    @org.hibernate.annotations.ColumnDefault("'ALL'")
    private String targetAudience = "ALL";

    /**
     * Comma-separated unit IDs if targetAudience = UNIT_IDS.
     * Example: "UNIT-ABC123,UNIT-DEF456"
     */
    @Column(name = "target_units", columnDefinition = "TEXT")
    private String targetUnits;

    /** Number of tenants this broadcast was sent to. */
    @Column(name = "recipients_count", nullable = false)
    private int recipientsCount = 0;

    /** Number of tenants who have read the broadcast (in-app). */
    @Column(name = "read_count", nullable = false)
    private int readCount = 0;

    /** If true, broadcast is cancelled and won't be sent. */
    @Column(nullable = false)
    private boolean cancelled = false;

    /** Rent charge that triggered this automatic reminder (null for manager-written broadcasts). */
    @Column(name = "source_charge_id")
    private Long sourceChargeId;

    /** Manager who created this broadcast. */
    @Column(name = "created_by", nullable = false, length = 255)
    private String createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at")
    private Instant updatedAt;

    // ── Getters / setters ──────────────────────────────────────────────────────

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public RentProperty getProperty() { return property; }
    public void setProperty(RentProperty property) { this.property = property; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getBody() { return body; }
    public void setBody(String body) { this.body = body; }

    public String getPriority() { return priority; }
    public void setPriority(String priority) { this.priority = priority; }

    public boolean isSendWhatsApp() { return sendWhatsApp; }
    public void setSendWhatsApp(boolean sendWhatsApp) { this.sendWhatsApp = sendWhatsApp; }

    public boolean isSendEmail() { return sendEmail; }
    public void setSendEmail(boolean sendEmail) { this.sendEmail = sendEmail; }

    public Instant getScheduledFor() { return scheduledFor; }
    public void setScheduledFor(Instant scheduledFor) { this.scheduledFor = scheduledFor; }

    public Instant getSentAt() { return sentAt; }
    public void setSentAt(Instant sentAt) { this.sentAt = sentAt; }

    public String getTargetAudience() { return targetAudience; }
    public void setTargetAudience(String targetAudience) { this.targetAudience = targetAudience; }

    public String getTargetUnits() { return targetUnits; }
    public void setTargetUnits(String targetUnits) { this.targetUnits = targetUnits; }

    public int getRecipientsCount() { return recipientsCount; }
    public void setRecipientsCount(int recipientsCount) { this.recipientsCount = recipientsCount; }

    public int getReadCount() { return readCount; }
    public void setReadCount(int readCount) { this.readCount = readCount; }

    public boolean isCancelled() { return cancelled; }
    public void setCancelled(boolean cancelled) { this.cancelled = cancelled; }

    public Long getSourceChargeId() { return sourceChargeId; }
    public void setSourceChargeId(Long sourceChargeId) { this.sourceChargeId = sourceChargeId; }

    public String getCreatedBy() { return createdBy; }
    public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
