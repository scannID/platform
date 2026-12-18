package com.scanny.entity;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * A rentable property (apartment block, office building, compound, etc.).
 * <p>
 * {@code ownerMomo} is the MoMo number that receives every rent payment —
 * always required even if the owner has no Scanny account.
 * {@code ownerAccount} is optional: when set, the owner can log in and see
 * payment history for this property.
 * <p>
 * {@code qrToken} drives the property-level QR code printed at the building
 * entrance: {@code /rent/pay/:qrToken}. Tenants scan it and select their unit.
 */
@Entity
@Table(name = "rent_properties")
public class RentProperty {

    @Id
    @Column(length = 36)
    private String id;

    @Column(nullable = false, length = 255)
    private String name;

    @Column(nullable = false, length = 512)
    private String address = "";

    @Column(nullable = false, length = 128)
    private String city = "";

    /** Human name of the property owner — always stored for display. */
    @Column(name = "owner_name", nullable = false, length = 255)
    private String ownerName;

    /** MoMo number to which rent payments are sent. */
    @Column(name = "owner_momo", nullable = false, length = 64)
    private String ownerMomo;

    /** Optional — links this property to a {@link RentAccount} for the owner dashboard. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "owner_account_id")
    private RentAccount ownerAccount;

    @Column(nullable = false, length = 8)
    private String currency = "UGX";

    /**
     * IANA time-zone ID used to compute {@code daysRemaining} on the tenant pay
     * page so a tenant in Kampala always sees the correct countdown even if the
     * server runs in UTC. Defaults to "Africa/Kampala".
     */
    @Column(nullable = false, length = 64)
    private String timezone = "Africa/Kampala";

    /**
     * When {@code true}, tenants may pay any amount from the configured minimum
     * up to the full outstanding balance. When {@code false}, only the full
     * balance is accepted.
     */
    @Column(name = "partial_payment_allowed", nullable = false)
    private boolean partialPaymentAllowed = true;

    /** Optional logo (uploaded image as a data URL, or an https URL) shown on the tenant pay page and receipts. */
    @Column(name = "logo_url", columnDefinition = "TEXT")
    private String logoUrl;

    // ── Late fee ──────────────────────────────────────────────────────────────

    /**
     * Type of late fee applied when a charge becomes OVERDUE.
     * {@code "NONE"} = no late fee (default).
     * {@code "FLAT"} = a fixed amount in the property's currency.
     * {@code "PERCENT"} = a percentage of the charge amount.
     */
    @Column(name = "late_fee_type", nullable = false, length = 16)
    private String lateFeeType = "NONE";

    /**
     * Late fee value.
     * When {@code lateFeeType = "FLAT"}: whole-number amount in the property's currency.
     * When {@code lateFeeType = "PERCENT"}: percentage × 100 (so 500 = 5.00%).
     * Ignored when {@code lateFeeType = "NONE"}.
     */
    @Column(name = "late_fee_amount", nullable = false)
    private long lateFeeAmount = 0;

    // ── Platform fee ──────────────────────────────────────────────────────────

    /**
     * Platform fee added on top of the tenant's payment.
     * The platform-level default (set in admin console) is used when this is 0.
     * A positive value overrides the platform default for this specific property.
     * Stored as whole-number UGX.
     */
    @Column(name = "platform_fee_override", nullable = false)
    private long platformFeeOverride = 0;

    /**
     * Property manager's management fee percentage of rent collected (0–100, e.g. 10 or 15).
     * Koddly's platform cut is calculated as {@code ownerAccount.commissionPercent}% of this management fee.
     */
    @Column(name = "management_fee_percent", nullable = false)
    private double managementFeePercent = 0.0;

    /**
     * Default grace period in days after the due date before a charge can be
     * marked overdue. Individual units can override this via {@code RentUnit.gracePeriodDays}.
     */
    @Column(name = "grace_period_days", nullable = false)
    private int gracePeriodDays = 0;

    /**
     * Total days after the due date before the system marks a charge OVERDUE
     * and applies late fees. 0 = use system default (7 days).
     */
    @Column(name = "overdue_after_days", nullable = false)
    private int overdueAfterDays = 0;

    /**
     * Minimum partial payment amount in the property's currency minor units.
     * Only enforced when {@code partialPaymentAllowed} is {@code true}.
     * 0 = no floor (any amount > 0 is accepted).
     */
    @Column(name = "min_payment_amount", nullable = false)
    private long minPaymentAmount = 0;

    // ── Vacancy / viewings ────────────────────────────────────────────────────

    /** When true, the public viewing-fee payment flow is disabled for this property. */
    @Column(name = "viewings_paused", nullable = false)
    private boolean viewingsPaused = false;

    /** Fee (whole UGX) a prospective tenant pays to view vacant units. 0 = platform default (5000). */
    @Column(name = "viewing_fee_ugx", nullable = false)
    private long viewingFeeUgx = 5000;

    /** Property-level QR token — tenants scan → pick unit → pay. */
    @Column(name = "qr_token", nullable = false, unique = true, length = 128)
    private String qrToken;

    @OneToMany(mappedBy = "property", cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.LAZY)
    @OrderBy("unitNumber ASC")
    private List<RentUnit> units = new ArrayList<>();

    @OneToMany(mappedBy = "property", cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.LAZY)
    private List<RentPropertyAccess> accessList = new ArrayList<>();

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "created_by", length = 255)
    private String createdBy = "system";

    @Column(name = "updated_at")
    private Instant updatedAt;

    // ── Getters / setters ────────────────────────────────────────────────────

    public String getId()                        { return id; }
    public void setId(String id)                 { this.id = id; }

    public String getName()                      { return name; }
    public void setName(String n)                { this.name = n; }

    public String getAddress()                   { return address; }
    public void setAddress(String a)             { this.address = a != null ? a : ""; }

    public String getCity()                      { return city; }
    public void setCity(String c)                { this.city = c != null ? c : ""; }

    public String getOwnerName()                 { return ownerName; }
    public void setOwnerName(String n)           { this.ownerName = n; }

    public String getOwnerMomo()                 { return ownerMomo; }
    public void setOwnerMomo(String m)           { this.ownerMomo = m; }

    public RentAccount getOwnerAccount()         { return ownerAccount; }
    public void setOwnerAccount(RentAccount a)   { this.ownerAccount = a; }

    public String getCurrency()                  { return currency; }
    public void setCurrency(String c)            { this.currency = c != null ? c : "UGX"; }

    public String getTimezone()                  { return timezone; }
    public void setTimezone(String tz)           { this.timezone = tz != null && !tz.isBlank() ? tz : "Africa/Kampala"; }

    public String getLogoUrl()                   { return logoUrl; }
    public void setLogoUrl(String u)             { this.logoUrl = u; }

    public boolean isPartialPaymentAllowed()     { return partialPaymentAllowed; }
    public void setPartialPaymentAllowed(boolean b) { this.partialPaymentAllowed = b; }

    public long getMinPaymentAmount()            { return minPaymentAmount; }
    public void setMinPaymentAmount(long m)      { this.minPaymentAmount = Math.max(0, m); }

    public boolean isViewingsPaused()            { return viewingsPaused; }
    public void setViewingsPaused(boolean p)     { this.viewingsPaused = p; }

    public long getViewingFeeUgx()               { return viewingFeeUgx; }
    public void setViewingFeeUgx(long f)         { this.viewingFeeUgx = Math.max(0, f); }

    public String getQrToken()                   { return qrToken; }
    public void setQrToken(String t)             { this.qrToken = t; }

    public List<RentUnit> getUnits()             { return units; }
    public void setUnits(List<RentUnit> u)       { this.units = u; }

    public List<RentPropertyAccess> getAccessList()          { return accessList; }
    public void setAccessList(List<RentPropertyAccess> al)   { this.accessList = al; }

    public String getLateFeeType()               { return lateFeeType != null ? lateFeeType : "NONE"; }
    public void setLateFeeType(String t)         { this.lateFeeType = (t != null && !t.isBlank()) ? t.toUpperCase() : "NONE"; }

    public long getLateFeeAmount()               { return lateFeeAmount; }
    public void setLateFeeAmount(long a)         { this.lateFeeAmount = Math.max(0, a); }

    public long getPlatformFeeOverride()         { return platformFeeOverride; }
    public void setPlatformFeeOverride(long f)   { this.platformFeeOverride = Math.max(0, f); }

    public double getManagementFeePercent()      { return managementFeePercent; }
    public void setManagementFeePercent(double p){ this.managementFeePercent = Math.max(0.0, Math.min(100.0, p)); }

    /** Koddly's share (%) of the manager's cut, configured on the owning RentAccount (0–100). */
    public int getPlatformSharePercent() {
        return ownerAccount != null ? ownerAccount.getCommissionPercent() : 0;
    }

    /** Computes the manager's gross management cut (in whole currency units) on a rent payment. */
    public long computeManagementFee(long rentAmount) {
        if (rentAmount <= 0 || managementFeePercent <= 0.0) return 0L;
        return Math.round(rentAmount * managementFeePercent / 100.0);
    }

    /** Computes Koddly's deduction from the manager's gross cut. */
    public long computePlatformCut(long managementFeeAmount) {
        int share = getPlatformSharePercent();
        if (managementFeeAmount <= 0 || share <= 0) return 0L;
        return Math.round(managementFeeAmount * share / 100.0);
    }

    public int getGracePeriodDays()              { return gracePeriodDays; }
    public void setGracePeriodDays(int d)        { this.gracePeriodDays = Math.max(0, d); }

    public int getOverdueAfterDays()             { return overdueAfterDays; }
    public void setOverdueAfterDays(int d)       { this.overdueAfterDays = Math.max(0, d); }

    public Instant getCreatedAt()                { return createdAt; }
    public void setCreatedAt(Instant t)          { this.createdAt = t; }

    public String getCreatedBy()                 { return createdBy; }
    public void setCreatedBy(String by)          { this.createdBy = by != null ? by : "system"; }

    public Instant getUpdatedAt()                { return updatedAt; }
    public void setUpdatedAt(Instant t)          { this.updatedAt = t; }

    /**
     * Computes the late fee amount to add when a charge becomes OVERDUE.
     * Returns 0 if no late fee is configured.
     *
     * @param chargeAmount the original charge amount (used for PERCENT calculation)
     */
    public long computeLateFee(long chargeAmount) {
        return switch (getLateFeeType()) {
            case "FLAT"    -> lateFeeAmount;
            case "PERCENT" -> Math.round(chargeAmount * lateFeeAmount / 10000.0); // lateFeeAmount is pct × 100
            default        -> 0L;
        };
    }
}
