package com.scanny.dto;

import com.scanny.entity.RentAccount;
import com.scanny.entity.RentCharge;
import com.scanny.entity.RentMaintenanceRequest;
import com.scanny.entity.RentPayment;
import com.scanny.entity.RentProperty;
import com.scanny.entity.RentPropertyAccess;
import com.scanny.entity.RentTenant;
import com.scanny.entity.RentUnit;
import com.scanny.model.enums.PropertyAccessRole;
import com.scanny.model.enums.RentChargeStatus;
import com.scanny.model.enums.RentPaymentStatus;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * All request / response DTOs for the rent collection feature.
 *
 * <p>Naming conventions:
 * <ul>
 *   <li>*Request  — inbound from the frontend</li>
 *   <li>*Response — outbound to the frontend</li>
 *   <li>*Summary  — lightweight list-view projection</li>
 * </ul>
 */
public final class RentDtos {

    private RentDtos() {}

    // ═══════════════════════════════════════════════════════════════════════
    // REQUESTS
    // ═══════════════════════════════════════════════════════════════════════

    /** Create a new rent account (manager or owner self-registration). */
    public record CreateAccountRequest(
            @NotBlank @Size(max = 255) String name,
            @NotBlank @Email @Size(max = 255) String email,
            @Size(max = 32) String phone
    ) {}

    /** Keycloak-based registration request for a new rent manager account. */
    public record RegisterRentManagerRequest(
            @NotBlank @Size(max = 255) String name,
            @NotBlank @Email @Size(max = 255) String email,
            @Size(max = 32) String phone,
            /** MoMo number — optionally collected at registration for convenience. */
            @Size(max = 64) String ownerMomo
    ) {}

    /** Create a property under an account's portfolio. */
    public record CreatePropertyRequest(
            @NotBlank @Size(max = 255) String name,
            @Size(max = 512) String address,
            @Size(max = 128) String city,
            /** Human name of the owner (for display). */
            @NotBlank @Size(max = 255) String ownerName,
            /** MoMo number where all rent payments for this property go. */
            @NotBlank @Size(max = 64) String ownerMomo,
            /**
             * Optional: email of an existing or new RentAccount to link as the
             * owner account (gives them read-only dashboard access).
             */
            @Email @Size(max = 255) String ownerEmail,
            @Size(max = 8) String currency,
            /**
             * IANA time-zone ID for this property (e.g. "Africa/Kampala", "Africa/Nairobi").
             * Used to compute daysRemaining on the tenant pay page.
             * Null = use server default ("Africa/Kampala").
             */
            @Size(max = 64) String timezone,
            /**
             * Whether tenants may pay less than the full outstanding balance.
             * Null = default true.
             */
            Boolean partialPaymentAllowed,
            /**
             * Minimum partial payment amount (minor units). Only applies when
             * partialPaymentAllowed = true. Null or 0 = no floor.
             */
            @Min(0) Long minPaymentAmount
    ) {}

    /**
     * Admin-console KYC: create a property-manager company account and email
     * Keycloak attestation (VERIFY_EMAIL + UPDATE_PASSWORD). The manager then
     * logs in and creates their own properties — same pattern as Add Merchant.
     */
    public record AdminCreateRentManagerRequest(
            @NotBlank @Size(max = 255) String companyName,
            @NotBlank @Email @Size(max = 255) String email,
            @NotBlank @Size(max = 32) String phone,
            @Size(max = 255) String contactName,
            /** Uganda National ID (NIN) of authorised contact / director. */
            @NotBlank @Size(max = 32) String nationalIdNumber,
            /** URSB Business Registration Number — only registered companies. */
            @NotBlank @Size(max = 64) String businessRegistrationNumber,
            @Size(max = 512) String businessAddress,
            @Size(max = 128) String city,
            /** MOBILE_MONEY | BANK_ACCOUNT — where commission cut is paid. */
            @NotBlank @Size(max = 20) String payoutType,
            @Size(max = 32) String momoProvider,
            @Size(max = 64) String momoNumber,
            @Size(max = 255) String momoAccountName,
            @Size(max = 100) String bankName,
            @Size(max = 64) String bankAccountNumber,
            @Size(max = 255) String bankAccountName,
            @Size(max = 100) String bankBranch,
            /** Manager share of platform fee (0–100). Null = 0. */
            @Min(0) Integer commissionPercent,
            @Size(max = 2000) String kycNotes
    ) {}

    public record AdminCreateRentManagerResponse(
            AccountResponse account,
            String email,
            boolean inviteEmailSent,
            String message
    ) {}

    /** Grant / invite staff access to a property (admin-console style: pick what they can see). */
    public record GrantAccessRequest(
            /** Email of the account to grant access to. */
            @NotBlank @Email String email,
            /** Display name for the invite / Keycloak profile. */
            @Size(max = 255) String displayName,
            /**
             * Optional legacy role. When omitted, derived from {@code permissions}
             * (VIEW_STAFF / VIEW_CONFIG → MANAGER, VIEW_RENT → COLLECTOR, etc.).
             */
            String role,
            /**
             * Section permissions (RentPermission names) — what sidebar items they can see.
             * Same pattern as admin invite permissions.
             */
            java.util.List<String> permissions
    ) {}

    /** Add a unit to a property. */
    public record CreateUnitRequest(
            @NotBlank @Size(max = 64) String unitNumber,
            @Size(max = 32) String floor,
            @Min(1) long monthlyAmount,
            Long depositAmount,
            /**
             * Day of the month (1–28) rent is due. Null = inherit property default (5).
             * Clamped to 28 to avoid month-length edge cases.
             */
            Integer dueDayOfMonth,
            /**
             * Calendar days after the due date before the charge becomes OVERDUE.
             * Null or absent = 0 (strict — overdue the day after due date).
             */
            Integer gracePeriodDays,
            /** Number of bedrooms (0 for studios, null for unspecified). */
            Integer bedrooms,
            /** Number of bathrooms. */
            Integer bathrooms,
            /** Comma-separated amenities (WiFi, AC, Parking, Furnished, etc.). */
            @Size(max = 1000) String amenities
    ) {}

    /** Update a unit's rent amount, deposit, or due-day config. */
    public record UpdateUnitRequest(
            @Size(max = 64) String unitNumber,
            @Size(max = 32) String floor,
            @Min(0) Long monthlyAmount,
            @Min(0) Long depositAmount,
            /** 1–28, null = no change. */
            Integer dueDayOfMonth,
            /** >= 0, null = no change. */
            Integer gracePeriodDays,
            /** Number of bedrooms. */
            Integer bedrooms,
            /** Number of bathrooms. */
            Integer bathrooms,
            /** Comma-separated amenities. */
            @Size(max = 1000) String amenities
    ) {}

    /** Add a tenant to a unit. */
    public record CreateTenantRequest(
            @NotBlank @Size(max = 255) String name,
            @NotBlank @Size(max = 32) String phone,
            @Email @Size(max = 255) String email,
            /**
             * ISO date string "YYYY-MM-DD". The date the lease starts ticking and
             * from which rent cycles are anchored. Defaults to today if not provided.
             */
            String activationDate,
            /** Lease term in whole months. Must be ≥ 1. Defaults to max(12, prepaidMonths). */
            Integer termMonths,
            String moveInDate,   // ISO date string "2026-11-01", nullable (alias for activationDate on tenant record)
            /**
             * Optional end date of the current lease (ISO date string "2027-10-31").
             * Computed automatically from activationDate + termMonths; this field is
             * accepted for backward compatibility but the computed value takes precedence.
             */
            String leaseEnd,
            /** Optional national ID number for identification. */
            @Size(max = 64) String nationalIdNumber,
            /**
             * Total months paid at assignment. Those cycles are created as PAID
             * automatically (no separate Generate / Mark paid step). When
             * {@code securityDepositReceived} is true, ONE of these months is the
             * refundable security deposit, so only (months paid − 1) are marked as rent.
             */
            Integer prepaidMonths,
            /**
             * When true, one of the months paid is held as the refundable security deposit
             * (returned on vacating, less any damage). Requires at least 1 month paid.
             */
            Boolean securityDepositReceived
    ) {}

    /**
     * Generate rent charges for a period.
     * The period label must follow "YYYY-MM" format, e.g. "2026-11".
     * Due date defaults to the 5th of the period month if omitted.
     */
    public record GenerateChargesRequest(
            @NotBlank String periodLabel,
            String dueDate   // ISO date string, nullable — defaults to 5th of period month
    ) {}

    /** Manually update a charge's status (e.g. waive it). PAID is payment-driven only. */
    public record UpdateChargeStatusRequest(
            @NotBlank String status,  // UNPAID | PARTIAL | WAIVED | OVERDUE (not PAID)
            /**
             * Required note explaining the override. Must be non-blank when the
             * status is WAIVED. May be empty otherwise.
             */
            @Size(max = 2000) String notes
    ) {}

    /** Customer initiates a rent payment from the pay page. */
    public record InitiateRentPaymentRequest(
            @NotBlank @Size(max = 32) String customerPhone,
            @Size(max = 255) String customerName,
            /** "MobileMoney" — only supported method for now. */
            String paymentMethod,
            /**
             * Requested payment amount in the property's currency minor units.
             * Must be > 0 and <= outstanding balance.
             * When null the server defaults to the full outstanding balance
             * (i.e. full-pay shortcut — always valid regardless of partial settings).
             */
            @Min(1) Long amount,
            /**
             * When true, the tenant is paying for the <em>next</em> rent period
             * (advance / future payment). The server will auto-create the next
             * period's charge if it doesn't exist yet and apply the payment to it.
             * When false or null, payment is applied to the current period's charge.
             */
            Boolean payAhead,
            /**
             * Rent periods (period labels from {@code /pay/{token}/periods}) to settle with
             * this one payment, e.g. last month's arrears plus the next one or two months.
             * Must be the oldest payable periods, in order; each is paid in full.
             * When present, {@code amount} and {@code payAhead} are ignored.
             */
            List<String> periodLabels
    ) {}

    /** One rent period the tenant can still pay: arrears, the current cycle, or an advance month. */
    public record PayablePeriod(
            String periodLabel,
            java.time.LocalDate periodStart,
            java.time.LocalDate dueDate,
            /** Full rent for the period (minor units). */
            long amount,
            /** Still unpaid (minor units). */
            long outstanding,
            /** Reserved by an in-flight payment (minor units). */
            long pending,
            /** OVERDUE | UNPAID | PARTIAL | UPCOMING */
            String status,
            /** ARREARS | CURRENT | ADVANCE */
            String kind,
            /** False while a payment for this period is already in progress. */
            boolean payable,
            /** True when the month falls after the lease end: paying it renews the lease. */
            boolean renewsLease
    ) {}

    public record PayablePeriodsResponse(
            String currency,
            List<PayablePeriod> periods,
            /** End of the lease the payments attach to (null when there is no lease). */
            java.time.LocalDate leaseEnd,
            /** ACTIVE | EXPIRED (null when there is no lease). */
            String leaseStatus,
            /**
             * Why paying cannot renew the lease: NOTICE (manager issued a notice to vacate) or
             * LAPSED (ended too long ago) — the manager has to step in. Null when renewal is open.
             */
            String renewalBlocked,
            /** Move-out date from a notice to vacate, if any. */
            java.time.LocalDate noticeEffectiveDate
    ) {}

    /** Update core property settings (name, address, payment config, etc.). */
    public record UpdatePropertyRequest(
            @Size(max = 255) String name,
            @Size(max = 512) String address,
            @Size(max = 128) String city,
            @Size(max = 255) String ownerName,
            @Size(max = 64) String ownerMomo,
            @Size(max = 8) String currency,
            @Size(max = 64) String timezone,
            Boolean partialPaymentAllowed,
            @Min(0) Long minPaymentAmount,
            /** NONE | FLAT | PERCENT — null = no change */
            @Size(max = 16) String lateFeeType,
            /** Flat UGX amount or percentage × 100. Null = no change. */
            @Min(0) Long lateFeeAmount,
            /** Per-property platform fee override in UGX. 0 = use platform default. Null = no change. */
            @Min(0) Long platformFeeOverride,
            /** Default grace period in days. Null = no change. */
            Integer gracePeriodDays,
            /** Days after due date before overdue. Null = no change. */
            Integer overdueAfterDays,
            /** Pause / resume the public viewing-fee flow. Null = no change. */
            Boolean viewingsPaused,
            /** Viewing fee in whole UGX. 0 = platform default (5000). Null = no change. */
            @Min(0) Long viewingFeeUgx,
            /** Manager's management fee percentage of rent collected (0–100). Null = no change. */
            Double managementFeePercent
    ) {}

    /** Update a tenant's contact info or lease end date. */
    public record UpdateTenantRequest(
            @Size(max = 32) String phone,
            @Size(max = 255) String email,
            /** ISO date string, null = no change. */
            String leaseEnd
    ) {}

    // ═══════════════════════════════════════════════════════════════════════
    // RESPONSES
    // ═══════════════════════════════════════════════════════════════════════

    public record AccountResponse(
            String id,
            String name,
            String email,
            String phone,
            String accessKey,
            Instant createdAt
    ) {
        public static AccountResponse from(RentAccount a) {
            return new AccountResponse(
                    a.getId(), a.getName(), a.getEmail(),
                    a.getPhone(), a.getAccessKey(), a.getCreatedAt());
        }
    }

    public record PropertyResponse(
            String id,
            String name,
            String address,
            String city,
            String ownerName,
            String ownerMomo,
            String currency,
            String timezone,
            boolean partialPaymentAllowed,
            long minPaymentAmount,
            /** NONE | FLAT | PERCENT */
            String lateFeeType,
            /** Flat UGX amount, or percentage × 100 (e.g. 500 = 5.00%). */
            long lateFeeAmount,
            /** Per-property platform fee override (0 = use platform default). */
            long platformFeeOverride,
            int gracePeriodDays,
            int overdueAfterDays,
            String qrToken,
            String qrCodeUrl,   // full /rent/pay/:qrToken URL for printing
            int unitCount,
            int activeTenantsCount,
            Instant createdAt,
            /** True when the public viewing-fee flow is paused. */
            boolean viewingsPaused,
            /** Viewing fee in whole UGX. */
            long viewingFeeUgx,
            /** Manager's management fee percentage of rent collected (0–100). */
            double managementFeePercent,
            /** Koddly's share (%) of the manager's cut (0–100, from owning RentAccount). */
            int platformSharePercent
    ) {
        public static PropertyResponse from(RentProperty p, String baseUrl) {
            int units = p.getUnits() != null ? p.getUnits().size() : 0;
            long active = p.getUnits() != null
                    ? p.getUnits().stream().filter(u -> u.getActiveTenant() != null).count()
                    : 0;
            return new PropertyResponse(
                    p.getId(), p.getName(), p.getAddress(), p.getCity(),
                    p.getOwnerName(), p.getOwnerMomo(), p.getCurrency(),
                    p.getTimezone(), p.isPartialPaymentAllowed(), p.getMinPaymentAmount(),
                    p.getLateFeeType(), p.getLateFeeAmount(), p.getPlatformFeeOverride(),
                    p.getGracePeriodDays(), p.getOverdueAfterDays(),
                    p.getQrToken(),
                    baseUrl + "/rent/pay/" + p.getQrToken(),
                    units, (int) active, p.getCreatedAt(),
                    p.isViewingsPaused(), p.getViewingFeeUgx(),
                    p.getManagementFeePercent(), p.getPlatformSharePercent());
        }
    }

    public record PropertyAccessResponse(
            String accountId,
            String accountName,
            String accountEmail,
            String role,
            Instant grantedAt,
            java.util.List<String> permissions,
            /** True when Keycloak emailed password setup; null on list responses. */
            Boolean inviteEmailSent
    ) {
        public static PropertyAccessResponse from(RentPropertyAccess a) {
            return from(a, null);
        }

        public static PropertyAccessResponse from(RentPropertyAccess a, Boolean inviteEmailSent) {
            java.util.List<String> perms = effectivePermissions(a);
            return new PropertyAccessResponse(
                    a.getAccount().getId(),
                    a.getAccount().getName(),
                    a.getAccount().getEmail(),
                    a.getRole().name(),
                    a.getGrantedAt(),
                    perms,
                    inviteEmailSent);
        }

        /** Stored permissions, or role defaults for legacy rows. */
        public static java.util.List<String> effectivePermissions(RentPropertyAccess a) {
            if (a.getPermissions() != null && !a.getPermissions().isEmpty()) {
                return a.getPermissions().stream().sorted().toList();
            }
            return defaultPermissionsForRole(a.getRole());
        }

        public static java.util.List<String> defaultPermissionsForRole(PropertyAccessRole role) {
            return switch (role) {
                case OWNER_MANAGER, MANAGER -> java.util.List.of(
                        "VIEW_OVERVIEW", "VIEW_PROPERTIES", "VIEW_TENANTS", "VIEW_RENT",
                        "VIEW_QUERIES", "VIEW_LEASES", "VIEW_REPORTS", "VIEW_ACCOUNTING",
                        "VIEW_STAFF", "VIEW_COLLECTIONS", "VIEW_CONFIG");
                case OWNER -> java.util.List.of(
                        "VIEW_OVERVIEW", "VIEW_PROPERTIES", "VIEW_REPORTS", "VIEW_ACCOUNTING");
                case COLLECTOR -> java.util.List.of(
                        "VIEW_OVERVIEW", "VIEW_PROPERTIES", "VIEW_RENT",
                        "VIEW_ACCOUNTING", "VIEW_COLLECTIONS");
                case CARETAKER -> java.util.List.of(
                        "VIEW_OVERVIEW", "VIEW_PROPERTIES", "VIEW_QUERIES");
                case VIEWER -> java.util.List.of(
                        "VIEW_OVERVIEW", "VIEW_PROPERTIES", "VIEW_REPORTS", "VIEW_ACCOUNTING");
            };
        }
    }

    public record UnitResponse(
            String id,
            String propertyId,
            String unitNumber,
            String floor,
            long monthlyAmount,
            long depositAmount,
            String currency,
            int dueDayOfMonth,
            int gracePeriodDays,
            Integer bedrooms,
            Integer bathrooms,
            String amenities,
            String qrToken,
            String qrCodeUrl,
            TenantSummary activeTenant,   // null when vacant
            Instant createdAt
    ) {
        public static UnitResponse from(RentUnit u, String baseUrl) {
            TenantSummary ts = u.getActiveTenant() != null
                    ? TenantSummary.fromWithUrl(u.getActiveTenant(), baseUrl) : null;
            String unitQr = u.getQrToken();
            return new UnitResponse(
                    u.getId(),
                    u.getProperty().getId(),
                    u.getUnitNumber(),
                    u.getFloor(),
                    u.getMonthlyAmount(),
                    u.getDepositAmount(),
                    u.getProperty().getCurrency(),
                    u.getDueDayOfMonth(),
                    u.getGracePeriodDays(),
                    u.getBedrooms(),
                    u.getBathrooms(),
                    u.getAmenities(),
                    unitQr,
                    unitQr != null ? baseUrl + "/rent/pay/" + unitQr : null,
                    ts,
                    u.getCreatedAt());
        }
    }

    public record TenantSummary(
            String id,
            String name,
            String phone,
            String email,
            String payToken,
            String payUrl,
            LocalDate moveInDate,
            LocalDate leaseEnd,
            boolean active
    ) {
        public static TenantSummary from(RentTenant t) {
            return new TenantSummary(
                    t.getId(), t.getName(), t.getPhone(), t.getEmail(),
                    t.getPayToken(), null,   // payUrl built in full response
                    t.getMoveInDate(), t.getLeaseEnd(), t.isActive());
        }

        public static TenantSummary fromWithUrl(RentTenant t, String baseUrl) {
            return new TenantSummary(
                    t.getId(), t.getName(), t.getPhone(), t.getEmail(),
                    t.getPayToken(),
                    baseUrl + "/rent/pay/" + t.getPayToken(),
                    t.getMoveInDate(), t.getLeaseEnd(), t.isActive());
        }
    }

    public record ChargeResponse(
            Long id,
            String tenantId,
            String tenantName,
            String unitId,
            String unitNumber,
            long amount,
            long paidAmount,
            long outstandingAmount,
            String currency,
            String periodLabel,
            LocalDate dueDate,
            String status,
            String notes,
            List<PaymentSummary> payments,
            Instant createdAt,
            /** RENT | DEPOSIT | UTILITY | OTHER */
            String chargeType,
            String label,
            Instant lastContactedAt,
            String collectionsNote
    ) {
        public static ChargeResponse from(RentCharge c) {
            List<PaymentSummary> pmts = c.getPayments() != null
                    ? c.getPayments().stream().map(PaymentSummary::from).toList()
                    : List.of();
            return new ChargeResponse(
                    c.getId(),
                    c.getTenant().getId(),
                    c.getTenant().getName(),
                    c.getUnit().getId(),
                    c.getUnit().getUnitNumber(),
                    c.getAmount(),
                    c.getPaidAmount(),
                    c.getOutstandingAmount(),
                    c.getCurrency(),
                    c.getPeriodLabel(),
                    c.getDueDate(),
                    c.getStatus().name(),
                    c.getNotes(),
                    pmts,
                    c.getCreatedAt(),
                    c.getChargeType(),
                    c.getLabel(),
                    c.getLastContactedAt(),
                    c.getCollectionsNote());
        }
    }

    public record PaymentSummary(
            Long id,
            String transactionRef,
            long amount,
            String currency,
            String paymentMethod,
            String status,
            Instant paidAt,
            Instant failedAt,
            String failureReason,
            Instant createdAt,
            /** Charge period this payment applies to, e.g. "2026-11". */
            String periodLabel
    ) {
        public static PaymentSummary from(RentPayment p) {
            String period = null;
            try {
                if (p.getCharge() != null) period = p.getCharge().getPeriodLabel();
            } catch (Exception ignored) {
                // lazy charge may be unavailable outside a session
            }
            return new PaymentSummary(
                    p.getId(), p.getTransactionRef(),
                    p.getAmount(), p.getCurrency(), p.getPaymentMethod().name(),
                    p.getStatus().name(),
                    p.getPaidAt(), p.getFailedAt(), p.getFailureReason(),
                    p.getCreatedAt(),
                    period);
        }
    }

    /**
     * Returned to the tenant's pay page when they scan a property or unit QR.
     * Contains just enough to show the payment form — deliberately excludes
     * the owner's phone number and any other tenant's data.
     */
    public record TenantPayContext(
            /** Which token was resolved: "property", "unit", or "tenant". */
            String tokenType,
            String propertyId,
            String propertyName,
            String ownerName,
            /** Owner's MoMo/phone number for contact purposes. */
            String ownerPhone,
            String currency,
            /** Non-null when token resolves to a specific unit. */
            String unitId,
            String unitNumber,
            /** Non-null when token resolves to a specific tenant. */
            String tenantId,
            /** Tenant's first name only — no surname exposed. */
            String tenantFirstName,
            // ── Charge / balance ──────────────────────────────────────────────
            /** Full monthly rent amount for the period (minor units). */
            Long totalRent,
            /** Sum of completed payments so far this period (minor units). */
            Long paidAmount,
            /** Outstanding balance = totalRent − paidAmount (minor units). */
            Long balance,
            /**
             * Sum of in-flight Pending payments for this period (minor units).
             * Reserved against the balance so a second full pay cannot start.
             */
            Long pendingAmount,
            /** ISO year-month label of the current charge period, e.g. "2026-11". */
            String periodLabel,
            /** Start date of the current rent cycle — anchored to the lease activation day-of-month. */
            java.time.LocalDate periodStart,
            /** ISO date of the charge due date (end of current cycle). */
            java.time.LocalDate dueDate,
            /**
             * Days until due date (positive = days remaining, negative = days overdue).
             * Computed server-side using the property's timezone.
             * Null when no active charge exists.
             */
            Integer daysRemaining,
            /** Computed charge status — UNPAID, PARTIAL, PAID, OVERDUE, WAIVED. */
            String chargeStatus,
            // ── Lease ─────────────────────────────────────────────────────────
            /** ISO date the lease started (tenancy activation date). */
            java.time.LocalDate tenancyStart,
            /** ISO date the lease expires. */
            java.time.LocalDate leaseEnd,
            /** Total lease term in months. */
            Integer leaseTermMonths,
            /** Which month of the lease the tenant is currently in (1-based). */
            Integer monthNumber,
            /** Days remaining on the whole lease (may be negative if expired). */
            Long leaseDaysRemaining,
            /** When the manager issued a notice to vacate (null if none). The tenant must be able to see this. */
            java.time.Instant noticeGivenAt,
            /** The move-out date stated on the notice (null if no notice has been given). */
            java.time.LocalDate noticeEffectiveDate,
            /** Why the tenant must vacate (null if no notice). */
            String noticeReason,
            /** Months marked paid at assignment (0 if none). */
            Integer prepaidMonths,
            /** Whether security deposit was confirmed received at assignment. */
            Boolean securityDepositReceived,
            /** Unit security deposit amount (minor units). */
            Long depositAmount,
            /**
             * Live security-deposit ledger for this unit (held / refunded / deductions).
             * Null on property-level tokens or when no ledger rows exist.
             */
            TenantDepositSummary depositSummary,
            /** Late fee type: NONE | FLAT | PERCENT. */
            String lateFeeType,
            /**
             * Flat amount in property currency, or percentage × 100 when PERCENT
             * (500 = 5.00%). Ignored when lateFeeType is NONE.
             */
            Long lateFeeAmount,
            /** Grace days after due date before late fee / overdue marking. */
            Integer gracePeriodDays,
            /** Days after due date before the charge is marked overdue. */
            Integer overdueAfterDays,
            // ── Payment config ────────────────────────────────────────────────
            /** Whether the tenant may pay less than the full outstanding balance. */
            boolean partialPaymentAllowed,
            /**
             * Minimum partial payment amount (minor units).
             * 0 when partialPaymentAllowed = false or no minimum is configured.
             */
            long minPaymentAmount,
            // ── Recent payments ───────────────────────────────────────────────
            /**
             * Payments toward the current charge period (Completed + Pending),
             * newest first — used to track partial pays for the same month.
             */
            List<PaymentSummary> recentPayments,
            /**
             * Paid / waived cycle windows for the calendar (green ticks).
             * Empty when there is no tenant or no paid charges yet.
             */
            List<CoveredPeriod> coveredPeriods,
            // ── Unit picker (property-level token only) ───────────────────────
            /** List of units to pick from when token is property-level. */
            List<UnitPickOption> units,
            // ── Public viewing (property QR) ──────────────────────────────────
            /** Effective viewing fee in whole UGX (the property's config, or the platform default). */
            long viewingFeeUgx,
            /** True when the manager has paused the public viewing-fee flow. */
            boolean viewingsPaused
    ) {}

    /** One paid rent cycle window shown as covered days on the tenant calendar. */
    public record CoveredPeriod(
            java.time.LocalDate start,
            java.time.LocalDate end,
            /** Day the (last) payment for this cycle was received; null when waived. */
            java.time.LocalDate paidOn,
            /** Charge status for the cycle: PAID, WAIVED, UNPAID, PARTIAL, OVERDUE … */
            String status,
            /** Total of completed payments received for this cycle (whole UGX). */
            long amountPaid,
            /** Charge period label, e.g. "2026-12". */
            String periodLabel
    ) {}

    /** Tenant-visible security deposit ledger snapshot (no manager identity). */
    public record TenantDepositSummary(
            long held,
            long received,
            long refunded,
            long deducted,
            /** NONE | HELD | PARTIAL | REFUNDED */
            String status,
            List<TenantDepositEvent> events
    ) {}

    public record TenantDepositEvent(
            String entryType,
            long amount,
            String note,
            Instant createdAt
    ) {}

    public record UnitPickOption(
            String unitId,
            String unitNumber,
            String floor,
            long monthlyAmount,
            boolean hasActiveTenant,
            Integer bedrooms,
            Integer bathrooms,
            String amenities
    ) {}

    /** Result returned after a payment is successfully initiated. */
    public record InitiateRentPaymentResponse(
            boolean success,
            String message,
            String transactionRef,
            String paymentId,
            /** MoMo number the payer should expect a push from. */
            String paymentDestination,
            long amount,
            String currency,
            String periodLabel,
            /** Every period label this payment covers (one entry for ordinary payments). */
            List<String> periodLabels
    ) {}

    /**
     * Lightweight status response for the frontend polling endpoint.
     * The frontend polls this after initiating a payment to detect completion
     * without trusting a redirect alone.
     */
    public record PaymentStatusResponse(
            String transactionRef,
            /** Pending | Completed | Failed */
            String status,
            long amount,
            String currency,
            java.time.Instant paidAt,
            java.time.Instant failedAt,
            String failureReason
    ) {
        public static PaymentStatusResponse from(com.scanny.entity.RentPayment p) {
            return new PaymentStatusResponse(
                    p.getTransactionRef(),
                    p.getStatus().name(),
                    p.getAmount(),
                    p.getCurrency(),
                    p.getPaidAt(),
                    p.getFailedAt(),
                    p.getFailureReason());
        }
    }

    // ── Property view payment DTOs ─────────────────────────────────────────────

    /**
     * Request to initiate a property viewing payment.
     */
    public record InitiatePropertyViewPaymentRequest(
            @jakarta.validation.constraints.NotBlank(message = "Phone number is required")
            String phone
    ) {}

    /**
     * Response after initiating a property viewing payment.
     */
    public record InitiatePropertyViewPaymentResponse(
            boolean success,
            String message,
            String transactionRef,
            String paymentId,
            long amount,
            String currency
    ) {}

    /**
     * Check if viewer has already paid for this property.
     */
    public record PropertyViewAccessResponse(
            boolean hasAccess,
            String message,
            java.time.Instant paidAt,
            java.time.Instant expiresAt
    ) {}

    // ──────────────────────────────────────────────────────────────────────────

    /**
     * Full property dashboard: units with current-period charges,
     * recent payments, and portfolio-level stats.
     */
    public record PropertyDashboard(
            PropertyResponse property,
            String currentPeriod,       // "2026-11"
            long totalUnits,
            long occupiedUnits,
            long paidThisPeriod,
            long unpaidThisPeriod,
            long overdueCount,
            long totalCollectedThisPeriod,
            List<UnitDashboardRow> units,
            List<PaymentSummary> recentPayments,
            List<PropertyAccessResponse> accessList
    ) {}

    public record UnitDashboardRow(
            UnitResponse unit,
            ChargeResponse currentCharge    // null if no charge generated yet for period
    ) {}

    /** Lightweight portfolio entry — one row per property in the portfolio list. */
    public record PortfolioEntry(
            String propertyId,
            String propertyName,
            String city,
            String role,          // OWNER | MANAGER | OWNER_MANAGER
            int totalUnits,
            int occupiedUnits,
            int overdueCount,
            long totalCollectedThisMonth,
            String currency,
            /** Section permissions for this property (what they can see). */
            java.util.List<String> permissions
    ) {}

    // ── Maintenance ───────────────────────────────────────────────────────────

    public record MaintenanceRequest(
            String id,
            String propertyId,
            String propertyName,
            String unitId,
            String unitNumber,
            /** Tenancy that owns this request (null for legacy / unscoped rows). */
            String tenantId,
            String tenantName,
            String tenantPhone,
            String title,
            String description,
            /** LOW | NORMAL | HIGH | URGENT */
            String priority,
            String status,
            java.time.Instant submittedAt,
            java.time.Instant resolvedAt,
            String assigneeName,
            String assigneePhone,
            int boardOrder
    ) {
        public static MaintenanceRequest from(RentMaintenanceRequest r) {
            return new MaintenanceRequest(
                r.getId(),
                r.getProperty().getId(),
                r.getProperty().getName(),
                r.getUnit() != null ? r.getUnit().getId() : null,
                r.getUnit() != null ? r.getUnit().getUnitNumber() : null,
                r.getTenant() != null ? r.getTenant().getId() : null,
                r.getTenantName(),
                r.getTenantPhone(),
                r.getTitle(),
                r.getDescription(),
                r.getPriority(),
                r.getStatus(),
                r.getSubmittedAt(),
                r.getResolvedAt(),
                r.getAssigneeName(),
                r.getAssigneePhone(),
                r.getBoardOrder()
            );
        }
    }

    public record SubmitMaintenanceRequest(
            String title,
            String description,
            String tenantName,
            String tenantPhone,
            /** Optional: LOW | NORMAL | HIGH | URGENT. Defaults to NORMAL. */
            String priority
    ) {}

    /**
     * Updates a maintenance request's status. The kanban fields are optional —
     * null means "no change".
     */
    public record UpdateMaintenanceStatusRequest(
            String status,
            /** LOW | NORMAL | HIGH | URGENT */
            String priority,
            @Size(max = 255) String assigneeName,
            @Size(max = 32) String assigneePhone,
            Integer boardOrder
    ) {}

    /** PATCH body for a maintenance card: every field optional, null = no change. */
    public record UpdateMaintenanceRequest(
            String status,
            /** LOW | NORMAL | HIGH | URGENT */
            String priority,
            /** Blank string clears the assignee. */
            @Size(max = 255) String assigneeName,
            /** Blank string clears the assignee phone. */
            @Size(max = 32) String assigneePhone,
            Integer boardOrder
    ) {}

    // ── Manual payment recording ─────────────────────────────────────────────

    /**
     * Records a manual (non-gateway) payment against a charge.
     * The manager observed the tenant paying in cash, MoMo transfer, or bank
     * deposit, and is logging it here.
     *
     * <p>Overpayment is always rejected — credit balances are not stored.
     * Correct mistaken charges via waive/adjust instead. {@code carryCredit}
     * is ignored and kept only for API compatibility.
     */
    public record RecordManualPaymentRequest(
            @Min(1) long amount,
            /** CASH | MOMO | BANK | OTHER */
            @NotBlank String method,
            /** Optional reference (e.g. receipt number, MoMo transaction ID). */
            @Size(max = 255) String reference,
            /**
             * When true, an amount exceeding the outstanding balance is accepted
             * and recorded as credit. When false (default), overpayment is rejected
             * with a 400 error.
             */
            boolean carryCredit
    ) {}

    // ── Lease ─────────────────────────────────────────────────────────────────

    /** Summary of a lease returned by assignment and lookup endpoints. */
    public record LeaseResponse(
            String id,
            String tenantId,
            String unitId,
            long monthlyAmountSnapshot,
            String currency,
            java.time.LocalDate activationDate,
            int termMonths,
            java.time.LocalDate leaseEnd,
            /** PENDING | ACTIVE | EXPIRED | TERMINATED */
            String status,
            /** Which month of the lease (1-based, 0 if not yet started). */
            int monthNumber,
            /** Calendar days remaining on the full lease (negative if expired). */
            long leaseDaysRemaining,
            java.time.Instant noticeGivenAt,
            java.time.LocalDate noticeEffectiveDate,
            String noticeReason,
            /** Lease this one was renewed from (null if not a renewal). */
            String renewedFromLeaseId
    ) {}

    // ═══════════════════════════════════════════════════════════════════════
    // RENT OPS (reports, lifecycle, collections, deposits, pipeline, checklists)
    // ═══════════════════════════════════════════════════════════════════════

    // ── Lease lifecycle requests ─────────────────────────────────────────────

    public record RenewLeaseRequest(
            @Min(1) int termMonths
    ) {}

    public record GiveNoticeRequest(
            /** ISO date "YYYY-MM-DD" the notice takes effect (intended move-out). */
            @NotBlank String effectiveDate,
            /** Why the tenant must vacate — required and shown in the tenant inbox. */
            @NotBlank @Size(max = 1000) String reason
    ) {}

    public record TerminateLeaseRequest(
            @Size(max = 1000) String reason
    ) {}

    // ── Collections ──────────────────────────────────────────────────────────

    public record CollectionsTouchRequest(
            @Size(max = 2000) String note
    ) {}

    /** One overdue charge in the collections worklist. */
    public record CollectionItem(
            Long chargeId,
            String propertyId,
            String propertyName,
            String unitId,
            String unitNumber,
            String tenantId,
            String tenantName,
            String tenantPhone,
            long amount,
            long paidAmount,
            long outstandingAmount,
            String currency,
            String periodLabel,
            String chargeType,
            String label,
            LocalDate dueDate,
            long daysPastDue,
            String status,
            Instant lastContactedAt,
            String collectionsNote
    ) {
        public static CollectionItem from(RentCharge c, long daysPastDue) {
            RentUnit u = c.getUnit();
            RentProperty p = u.getProperty();
            return new CollectionItem(
                    c.getId(), p.getId(), p.getName(), u.getId(), u.getUnitNumber(),
                    c.getTenant().getId(), c.getTenant().getName(), c.getTenant().getPhone(),
                    c.getAmount(), c.getPaidAmount(), c.getOutstandingAmount(),
                    c.getCurrency(), c.getPeriodLabel(), c.getChargeType(), c.getLabel(),
                    c.getDueDate(), daysPastDue, c.getStatus().name(),
                    c.getLastContactedAt(), c.getCollectionsNote());
        }
    }

    // ── Reports / statement ──────────────────────────────────────────────────

    /**
     * One month of portfolio rent-book totals for the activity chart.
     * Driven by charges for {@code period} (YYYY-MM) — not per-property points.
     */
    public record RentBookPoint(
            /** YYYY-MM */
            String period,
            /** Short axis label, e.g. "Jan 26". */
            String label,
            /** Sum of charge amounts billed that period. */
            long allUnits,
            /**
             * Cash collected in that calendar month (completed payments by paidAt).
             * Prepaid assignment of N months counts N × rent in the month money was received.
             */
            long occupied,
            /** Outstanding on OVERDUE charges for that period. */
            long arrears,
            /** Billed − collected (not yet collected). */
            long vacant
    ) {}

    /** Month-series rent book ending at {@code period}. */
    public record RentBookSeriesResponse(
            /** Selected end period YYYY-MM. */
            String period,
            String currency,
            List<RentBookPoint> points,
            /**
             * Portfolio rent money in at assignment for current occupants:
             * max(Σ prepaidMonths × rent, Σ completed payments for active tenants).
             * Does not include security deposits.
             */
            long assignmentCollected,
            /**
             * Security deposits currently held for active occupants
             * (assignment flag and/or deposit ledger).
             */
            long depositsHeld,
            /** Number of current leases that hold a security deposit. */
            long depositsHeldCount,
            /** Security deposit amounts refunded via the deposit ledger. */
            long depositsRefunded,
            /** Number of REFUND ledger rows. */
            long depositsRefundedCount,
            /** Recent refund rows for the dashboard breakdown (newest first). */
            List<DepositRefundDetail> recentRefunds
    ) {}

    /** One refund row shown under Security refunded on the dashboard. */
    public record DepositRefundDetail(
            String id,
            String propertyId,
            String unitId,
            String unitNumber,
            String tenantId,
            long amount,
            String note,
            Instant createdAt,
            String createdBy
    ) {}

    /** Portfolio (or single-property) aggregates. */
    public record ReportsResponse(
            /** Null for a portfolio-wide report. */
            String propertyId,
            int propertyCount,
            /** Property currency, or "MIXED" when a portfolio spans several currencies. */
            String currency,
            /** Occupied units / total units × 100, one decimal. */
            double occupancyPct,
            long totalUnits,
            long occupiedUnits,
            long vacantUnits,
            long activeLeases,
            /** Completed payments received in the current calendar month. */
            long collectedThisMonth,
            /** Outstanding balance on charges past their due date. */
            long overdueAmount,
            /** Open charges (UNPAID / PARTIAL / OVERDUE), due or not. */
            long unpaidCount,
            /** Open charges past their due date. */
            long overdueCount,
            /** Deposit ledger balance: RECEIVED − DEDUCTION − REFUND. */
            long depositsHeld,
            /** Outstanding overdue amount by days past due: keys 0_30, 31_60, 61_plus. */
            java.util.Map<String, Long> agingBuckets
    ) {}

    /** One line of a monthly statement (a charge or a payment). */
    public record StatementRow(
            LocalDate date,
            /** CHARGE | PAYMENT */
            String type,
            String unitNumber,
            String tenantName,
            String description,
            /** Amount charged (CHARGE rows). */
            long debit,
            /** Amount paid (PAYMENT rows). */
            long credit,
            String reference,
            String status,
            Long chargeId
    ) {}

    public record StatementResponse(
            String propertyId,
            String propertyName,
            String period,
            String currency,
            Instant generatedAt,
            long totalCharged,
            long totalPaid,
            /** totalCharged − totalPaid for the period. */
            long balance,
            List<StatementRow> rows
    ) {}

    // ── Deposit ledger ───────────────────────────────────────────────────────

    public record DepositLedgerRequest(
            /** RECEIVED | DEDUCTION | REFUND */
            @NotBlank String entryType,
            @Min(1) long amount,
            @Size(max = 1000) String note,
            /** Optional — defaults to the unit's active lease. */
            String leaseId
    ) {}

    public record DepositLedgerEntryResponse(
            String id,
            String leaseId,
            String propertyId,
            String unitId,
            String tenantId,
            String entryType,
            long amount,
            String note,
            Instant createdAt,
            String createdBy
    ) {
        public static DepositLedgerEntryResponse from(com.scanny.entity.RentDepositLedgerEntry e) {
            return new DepositLedgerEntryResponse(
                    e.getId(), e.getLeaseId(), e.getPropertyId(), e.getUnitId(), e.getTenantId(),
                    e.getEntryType(), e.getAmount(), e.getNote(), e.getCreatedAt(), e.getCreatedBy());
        }
    }

    public record DepositLedgerResponse(
            String propertyId,
            String unitId,
            /** Currently held: RECEIVED − DEDUCTION − REFUND. */
            long depositHeld,
            /** Total RECEIVED posted on the ledger. */
            long depositReceived,
            /** Total REFUND posted on the ledger. */
            long depositRefunded,
            /** Total DEDUCTION posted on the ledger. */
            long depositDeducted,
            /**
             * NONE | HELD | PARTIAL | REFUNDED
             * Derived from ledger balances for manager UI.
             */
            String status,
            List<DepositLedgerEntryResponse> entries,
            /** Monthly rent agreed on the current lease (0 when there is no lease). */
            long monthlyRent,
            /** Months the tenant paid up front: rent months + 1 month when a deposit was taken. */
            int monthsPaid,
            /** Everything handed over at assignment: monthlyRent × monthsPaid. */
            long totalPaid
    ) {}

    // ── Vacancy pipeline ─────────────────────────────────────────────────────

    public record CreateViewingLeadRequest(
            @NotBlank @Size(max = 32) String phone,
            @Size(max = 255) String name,
            String unitId,
            /** Defaults to INTERESTED. */
            String status,
            @Size(max = 2000) String notes
    ) {}

    public record UpdateViewingLeadRequest(
            /** INTERESTED | SCHEDULED | APPLIED | ACCEPTED | REJECTED | PAID_VIEW */
            String status,
            @Size(max = 2000) String notes,
            /** Blank string clears the unit. */
            String unitId,
            @Size(max = 255) String name
    ) {}

    public record ViewingLeadResponse(
            String id,
            String propertyId,
            String unitId,
            String phone,
            String name,
            String status,
            String notes,
            Instant createdAt,
            Instant updatedAt
    ) {
        public static ViewingLeadResponse from(com.scanny.entity.RentViewingLead l) {
            return new ViewingLeadResponse(
                    l.getId(), l.getPropertyId(), l.getUnitId(), l.getPhone(), l.getName(),
                    l.getStatus(), l.getNotes(), l.getCreatedAt(), l.getUpdatedAt());
        }
    }

    // ── Other charges ────────────────────────────────────────────────────────

    public record AdhocChargeRequest(
            @NotBlank String tenantId,
            @NotBlank String unitId,
            @Min(1) long amount,
            /** UTILITY | OTHER | DEPOSIT */
            @NotBlank String chargeType,
            @Size(max = 255) String label,
            /** ISO date, defaults to today. */
            String dueDate
    ) {}

    /** Bill every occupied unit on a property the same utility / other charge. */
    public record PropertyUtilityChargeRequest(
            @Min(1) long amount,
            /** UTILITY | OTHER — defaults to UTILITY. */
            String chargeType,
            @Size(max = 255) String label,
            /** ISO date, defaults to today. */
            String dueDate
    ) {}

    public record PropertyUtilityChargeResponse(
            int chargedUnits,
            long amountEach,
            List<ChargeResponse> charges
    ) {}

    // ── Access management ────────────────────────────────────────────────────

    public record RevokeAccessRequest(
            @NotBlank @Email String email
    ) {}

    public record UpdateAccessRequest(
            @NotBlank @Email String email,
            /** OWNER | OWNER_MANAGER | MANAGER | COLLECTOR | CARETAKER | VIEWER — null = no change. */
            String role,
            /** false revokes the account's access — null/true = keep. */
            Boolean active,
            /** When non-null, replaces the granted section permissions. */
            java.util.List<String> permissions
    ) {}

    // ── Simple property accounting ───────────────────────────────────────────

    public record PropertyAccountingSummary(
            String propertyId,
            String propertyName,
            String currency,
            long rentCollected,
            long outstanding,
            long overdueOutstanding,
            long depositsHeld,
            long depositsRefunded,
            long expenses,
            /** rentCollected − expenses */
            long netCash,
            long paymentCount,
            long expenseCount,
            String from,
            String to,
            /** Property manager's configured management fee % (0–100). */
            double managementFeePercent,
            /** Koddly's share (%) of the manager's cut (0–100). */
            int platformSharePercent,
            /** Total gross management cut earned on payments in this period. */
            long managementCut,
            /** Total Koddly platform deduction from the management cut in this period. */
            long platformCut,
            /** managementCut − platformCut (net to manager). */
            long netManagerCut
    ) {}

    public record PropertyAccountingEntry(
            String id,
            /** RENT | DEPOSIT_REFUND | EXPENSE */
            String type,
            long amount,
            String label,
            String note,
            String unitNumber,
            String createdAt,
            String createdBy
    ) {}

    public record PropertyAccountingLedgerResponse(
            List<PropertyAccountingEntry> entries,
            int page,
            int size,
            long totalElements,
            int totalPages
    ) {}

    public record CreatePropertyExpenseRequest(
            @Min(1) long amount,
            @NotBlank @Size(max = 64) String category,
            @Size(max = 1000) String note,
            /** ISO date; defaults to today. */
            String spentOn
    ) {}

    public record PropertyExpenseResponse(
            String id,
            String propertyId,
            long amount,
            String category,
            String note,
            java.time.LocalDate spentOn,
            Instant createdAt,
            String createdBy
    ) {}

    // ── Move-in / move-out checklist ─────────────────────────────────────────

    public record UpdateChecklistItemRequest(
            @jakarta.validation.constraints.NotNull Boolean done
    ) {}

    public record ChecklistItemResponse(
            String id,
            String label,
            boolean done,
            int sortOrder
    ) {
        public static ChecklistItemResponse from(com.scanny.entity.RentChecklistItem i) {
            return new ChecklistItemResponse(i.getId(), i.getLabel(), i.isDone(), i.getSortOrder());
        }
    }

    public record ChecklistResponse(
            String id,
            /** MOVE_IN | MOVE_OUT */
            String type,
            String leaseId,
            String propertyId,
            String unitId,
            int doneCount,
            int totalCount,
            List<ChecklistItemResponse> items
    ) {}

    // ── Property-side tenant screening ────────────────────────────────────────

    public record TenantScreeningRequest(
            @jakarta.validation.constraints.NotBlank @Size(max = 64) String nin,
            String propertyId
    ) {}

    public record TenantScreeningCharge(
            String periodLabel,
            java.time.LocalDate dueDate,
            long amount,
            long paidAmount,
            long outstandingAmount,
            String status,
            String chargeType,
            String label
    ) {}

    public record TenantScreeningResponse(
            boolean found,
            String nin,
            String message,
            int stayCount,
            String tenantName,
            String tenantPhone,
            String tenantEmail,
            Boolean tenantActive,
            String propertyId,
            String propertyName,
            String city,
            String unitNumber,
            java.time.LocalDate moveInDate,
            java.time.LocalDate leaseEnd,
            String leaseStatus,
            Long monthlyAmount,
            String currency,
            int paidCharges,
            int overdueCharges,
            int unpaidCharges,
            long outstandingAmount,
            java.util.List<TenantScreeningCharge> charges
    ) {}
}
