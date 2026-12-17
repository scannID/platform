package com.scanny.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;

/**
 * A lease-related message to a tenant: automatic "your lease ends soon" reminders and the
 * "notice to vacate" message sent when a manager issues a notice.
 *
 * <p>Separate from {@link RentNotification} because that table is keyed on a rent charge,
 * whereas these messages belong to a lease. One row is written per channel (SMS / WHATSAPP);
 * {@code UNIQUE (lease_id, event_type, channel)} guarantees the daily job never double-sends.
 *
 * <h3>event_type values</h3>
 * <ul>
 *   <li>{@code LEASE_END_30D}, {@code LEASE_END_14D}, {@code LEASE_END_7D}, {@code LEASE_END_1D}</li>
 *   <li>{@code NOTICE_<yyyy-MM-dd>} — sent immediately when a manager issues a notice;
 *       the date is the move-out date, so changing the date notifies the tenant again</li>
 * </ul>
 */
@Entity
@Table(name = "rent_lease_reminders",
        uniqueConstraints = @UniqueConstraint(columnNames = {"lease_id", "event_type", "channel"}))
public class RentLeaseReminder {

    @Id
    @Column(length = 36)
    private String id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "lease_id", nullable = false)
    private RentLease lease;

    @Column(name = "event_type", nullable = false, length = 32)
    private String eventType;

    /** {@code SMS} or {@code WHATSAPP}. */
    @Column(nullable = false, length = 16)
    private String channel;

    @Column(nullable = false, length = 64)
    private String recipient;

    @Column(columnDefinition = "TEXT", nullable = false)
    private String body;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    /** When the message was dispatched. Null = not yet sent. */
    @Column(name = "sent_at")
    private Instant sentAt;

    /** PENDING | SENT | FAILED */
    @Column(name = "delivery_status", nullable = false, length = 16)
    private String deliveryStatus = "PENDING";

    @Column(name = "last_error", columnDefinition = "TEXT")
    private String lastError;

    public String getId()                 { return id; }
    public void setId(String id)          { this.id = id; }

    public RentLease getLease()           { return lease; }
    public void setLease(RentLease l)     { this.lease = l; }

    public String getEventType()          { return eventType; }
    public void setEventType(String t)    { this.eventType = t; }

    public String getChannel()            { return channel; }
    public void setChannel(String c)      { this.channel = c; }

    public String getRecipient()          { return recipient; }
    public void setRecipient(String r)    { this.recipient = r; }

    public String getBody()               { return body; }
    public void setBody(String b)         { this.body = b; }

    public Instant getCreatedAt()         { return createdAt; }
    public void setCreatedAt(Instant t)   { this.createdAt = t; }

    public Instant getSentAt()            { return sentAt; }
    public void setSentAt(Instant t)      { this.sentAt = t; }

    public String getDeliveryStatus()     { return deliveryStatus != null ? deliveryStatus : "PENDING"; }
    public void setDeliveryStatus(String s) { this.deliveryStatus = s != null ? s : "PENDING"; }

    public String getLastError()          { return lastError; }
    public void setLastError(String e)    { this.lastError = e; }
}
