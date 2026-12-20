package com.scanny.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/**
 * One movement on a unit's security-deposit ledger.
 *
 * <p>{@code entryType}: {@code RECEIVED} (money in), {@code DEDUCTION} (kept for
 * damages / arrears) or {@code REFUND} (returned to the tenant). The deposit
 * currently held is {@code RECEIVED − DEDUCTION − REFUND}.
 */
@Entity
@Table(name = "rent_deposit_ledger")
public class RentDepositLedgerEntry {

    @Id
    @Column(length = 36)
    private String id;

    @Column(name = "lease_id", length = 36)
    private String leaseId;

    @Column(name = "property_id", nullable = false, length = 36)
    private String propertyId;

    @Column(name = "unit_id", nullable = false, length = 36)
    private String unitId;

    @Column(name = "tenant_id", length = 36)
    private String tenantId;

    /** RECEIVED | DEDUCTION | REFUND */
    @Column(name = "entry_type", nullable = false, length = 16)
    private String entryType;

    @Column(nullable = false)
    private long amount;

    /** Manager's management fee cut snapshotted on RECEIVED deposit entries (whole currency units). */
    @Column(name = "management_fee_amount", nullable = false)
    private long managementFeeAmount = 0L;

    /** Koddly's platform cut snapshotted on RECEIVED deposit entries (whole currency units). */
    @Column(name = "platform_cut_amount", nullable = false)
    private long platformCutAmount = 0L;

    @Column(length = 1000)
    private String note;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "created_by", length = 255)
    private String createdBy = "system";

    // ── Getters / setters ────────────────────────────────────────────────────

    public String getId()                        { return id; }
    public void setId(String id)                 { this.id = id; }

    public String getLeaseId()                   { return leaseId; }
    public void setLeaseId(String leaseId)       { this.leaseId = leaseId; }

    public String getPropertyId()                { return propertyId; }
    public void setPropertyId(String p)          { this.propertyId = p; }

    public String getUnitId()                    { return unitId; }
    public void setUnitId(String u)              { this.unitId = u; }

    public String getTenantId()                  { return tenantId; }
    public void setTenantId(String t)            { this.tenantId = t; }

    public String getEntryType()                 { return entryType; }
    public void setEntryType(String t)           { this.entryType = t; }

    public long getAmount()                      { return amount; }
    public void setAmount(long a)                { this.amount = a; }

    public long getManagementFeeAmount()         { return managementFeeAmount; }
    public void setManagementFeeAmount(long fee) { this.managementFeeAmount = Math.max(0L, fee); }

    public long getPlatformCutAmount()           { return platformCutAmount; }
    public void setPlatformCutAmount(long cut)   { this.platformCutAmount = Math.max(0L, cut); }

    public String getNote()                      { return note; }
    public void setNote(String n)                { this.note = n; }

    public Instant getCreatedAt()                { return createdAt; }
    public void setCreatedAt(Instant t)          { this.createdAt = t; }

    public String getCreatedBy()                 { return createdBy; }
    public void setCreatedBy(String by)          { this.createdBy = by != null ? by : "system"; }
}
