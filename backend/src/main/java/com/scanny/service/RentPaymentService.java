package com.scanny.service;

import com.scanny.dto.PaymentDtos;
import com.scanny.dto.RentDtos;
import com.scanny.entity.RentCharge;
import com.scanny.entity.RentPayment;
import com.scanny.entity.RentProperty;
import com.scanny.entity.RentTenant;
import com.scanny.entity.RentUnit;
import com.scanny.exception.ApiException;
import com.scanny.model.enums.RentChargeStatus;
import com.scanny.model.enums.RentPaymentMethod;
import com.scanny.model.enums.RentPaymentStatus;
import com.scanny.payment.PaymentContext;
import com.scanny.payment.service.PaymentGatewayService;
import com.scanny.repository.RentChargeRepository;
import com.scanny.repository.RentDepositLedgerRepository;
import com.scanny.repository.RentPaymentRepository;
import com.scanny.repository.RentPropertyRepository;
import com.scanny.repository.RentTenantRepository;
import com.scanny.repository.RentUnitRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.time.YearMonth;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import com.scanny.accounting.AccountingEvent;
import com.scanny.accounting.AccountingEventPublisher;
import org.springframework.transaction.annotation.Transactional;

/**
 * Handles tenant-facing payment initiation and gateway-callback completion
 * for rent payments.
 *
 * <h3>Flow</h3>
 * <ol>
 *   <li>Tenant opens pay page → frontend resolves token →
 *       {@link #resolvePayContext} returns {@link RentDtos.TenantPayContext}.</li>
 *   <li>Tenant submits phone → {@link #initiatePayment} creates a
 *       {@link RentPayment} and calls {@link PaymentGatewayService} with
 *       {@code PaymentContext.RENT}.</li>
 *   <li>Gateway confirms → {@link #completePayment} is called by
 *       {@code PaymentIntentService.onPaid} → charge status recomputed.</li>
 * </ol>
 */
@Service
public class RentPaymentService {

    private static final Logger log = LoggerFactory.getLogger(RentPaymentService.class);

    private final RentPaymentRepository paymentRepository;
    private final RentChargeRepository chargeRepository;
    private final RentUnitRepository unitRepository;
    private final RentTenantRepository tenantRepository;
    private final RentPropertyRepository propertyRepository;
    private final RentDepositLedgerRepository depositLedgerRepository;
    private final RentPropertyService propertyService;
    private final RentChargeService chargeService;
    private final LeaseService leaseService;
    private final PaymentGatewayService paymentGatewayService;
    private final OutboxService outboxService;
    private final AuditService auditService;
    private final AccountingEventPublisher accountingEventPublisher;

    @Value("${scanny.customer-url}")
    private String customerUrl;

    public RentPaymentService(
            RentPaymentRepository paymentRepository,
            RentChargeRepository chargeRepository,
            RentUnitRepository unitRepository,
            RentTenantRepository tenantRepository,
            RentPropertyRepository propertyRepository,
            RentDepositLedgerRepository depositLedgerRepository,
            RentPropertyService propertyService,
            RentChargeService chargeService,
            LeaseService leaseService,
            PaymentGatewayService paymentGatewayService,
            OutboxService outboxService,
            AuditService auditService,
            AccountingEventPublisher accountingEventPublisher,
            ViewingConfigService viewingConfigService) {
        this.paymentRepository          = paymentRepository;
        this.chargeRepository           = chargeRepository;
        this.unitRepository             = unitRepository;
        this.tenantRepository           = tenantRepository;
        this.propertyRepository = propertyRepository;
        this.depositLedgerRepository = depositLedgerRepository;
        this.propertyService = propertyService;
        this.chargeService = chargeService;
        this.leaseService = leaseService;
        this.paymentGatewayService = paymentGatewayService;
        this.outboxService = outboxService;
        this.auditService              = auditService;
        this.accountingEventPublisher  = accountingEventPublisher;
        this.viewingConfigService = viewingConfigService;
    }

    private final ViewingConfigService viewingConfigService;

    @org.springframework.beans.factory.annotation.Autowired
    private com.scanny.repository.PaymentIntentRepository paymentIntentRepository;

    /**
     * Asks the gateway provider for the latest state of a still-pending rent payment.
     * Live providers confirm through webhooks; the stub provider has no webhook, so it
     * "approves" the prompt after its auto-complete delay when polled — which mimics the
     * tenant approving the MoMo prompt in prod. Once the intent is Paid the normal outbox
     * path calls {@link #completePayment}. Never throws: polling must stay cheap and safe.
     */
    public void refreshPendingGatewayStatus(String transactionRef) {
        try {
            boolean pending = paymentRepository.findByTransactionRef(transactionRef)
                    .map(p -> p.getStatus() == RentPaymentStatus.Pending)
                    .orElse(false);
            if (!pending) return;
            paymentIntentRepository
                    .findTopByContextAndReferenceIdAndStatusInOrderByCreatedAtDesc(
                            PaymentContext.RENT,
                            transactionRef,
                            List.of(com.scanny.payment.PaymentIntentStatus.Pending,
                                    com.scanny.payment.PaymentIntentStatus.Processing))
                    .ifPresent(intent -> paymentGatewayService.refreshStatus(intent.getId()));
        } catch (Exception e) {
            log.warn("[Rent] Gateway status refresh failed for {}: {}", transactionRef, e.getMessage());
        }
    }

    // ── Resolve pay context ───────────────────────────────────────────────────

    /** The property logo (data URL or https URL) for a pay token, or null when none is set. */
    @Transactional(readOnly = true)
    public String logoForToken(String token) {
        String propertyId = resolvePayContext(token).propertyId();
        return propertyService.requireProperty(propertyId).getLogoUrl();
    }

    /**
     * Resolves a token (property QR, unit QR, or tenant pay token) into the
     * full context needed to render the payment page.
     */
    @Transactional(readOnly = true)
    public RentDtos.TenantPayContext resolvePayContext(String token) {
        if (token == null || token.isBlank()) {
            throw new ApiException(400, "Token is required");
        }

        // 1. Try tenant pay token (most specific — personal link)
        var tenantOpt = tenantRepository.findByPayToken(token);
        if (tenantOpt.isPresent()) {
            return buildTenantContext(tenantOpt.get());
        }

        // 2. Try unit QR token
        var unitOpt = unitRepository.findByQrToken(token);
        if (unitOpt.isPresent()) {
            return buildUnitContext(unitOpt.get());
        }

        // 3. Try property QR token
        RentProperty property = propertyService.requirePropertyByToken(token);
        return buildPropertyContext(property);
    }

    private RentDtos.TenantPayContext buildTenantContext(RentTenant tenant) {
        if (!tenant.isActive()) {
            throw new ApiException(410, "This tenant is no longer active");
        }
        RentUnit unit     = tenant.getUnit();
        RentProperty prop = unit.getProperty();

        // Look up the active lease for this tenant's unit
        java.util.Optional<com.scanny.entity.RentLease> leaseOpt =
                leaseService.findActiveLeaseForTenant(tenant.getId());

        // Determine the current period — prefer lease cycle start, fall back to YearMonth.now()
        LocalDate today = LocalDate.now(java.time.ZoneId.of(
                prop.getTimezone() != null ? prop.getTimezone() : "Africa/Kampala"));
        String period;
        LocalDate periodStart = null;
        if (leaseOpt.isPresent()) {
            var lease = leaseOpt.get();
            LocalDate cs = lease.currentCycleStart(today);
            periodStart = cs;
            if (cs != null) {
                // Charges are labelled by cycle START month (see LeaseService.generateLeaseCharges).
                period = LeaseService.toPeriodLabel(cs);
            } else {
                period = currentPeriod();
            }
        } else {
            period = currentPeriod();
        }

        RentCharge charge = chargeRepository
                .findByTenant_IdAndPeriodLabel(tenant.getId(), period)
                .orElse(null);

        long totalRent  = (charge != null) ? charge.getAmount()    : unit.getMonthlyAmount();
        long paid       = (charge != null) ? charge.getPaidAmount() : 0;
        long balance    = (charge != null) ? charge.getOutstandingAmount() : totalRent;
        long pending    = (charge != null) ? charge.getPendingAmount() : 0;
        LocalDate due  = (charge != null) ? charge.getDueDate()
                                          : unit.dueDateForPeriod(period);
        // Prefer the charge's periodStart (set by the lease), fall back to lease-computed value
        if (charge != null && charge.getPeriodStart() != null) {
            periodStart = charge.getPeriodStart();
        }
        String status  = (charge != null) ? charge.getStatus().name() : "UNPAID";

        List<RentDtos.PaymentSummary> recent = recentPayments(tenant, charge);
        String firstName = firstWord(tenant.getName());

        // Lease context fields
        LocalDate tenancyStart = leaseOpt.map(l -> l.getActivationDate()).orElse(tenant.getMoveInDate());
        LocalDate leaseEndDate = leaseOpt.map(l -> l.getLeaseEnd()).orElse(tenant.getLeaseEnd());
        Integer leaseTermMonths = leaseOpt.map(l -> l.getTermMonths()).orElse(null);
        Integer monthNumber = leaseOpt.map(l -> l.currentMonthNumber(today)).orElse(null);
        Long leaseDaysRemaining = null;
        if (leaseOpt.isPresent()) {
            var l = leaseOpt.get();
            if (l.isCurrentlyActive()) {
                leaseDaysRemaining = today.until(l.getLeaseEnd(), java.time.temporal.ChronoUnit.DAYS);
            } else if (l.getStatus() == com.scanny.model.enums.RentLeaseStatus.EXPIRED) {
                leaseDaysRemaining = -(long) Math.abs(today.until(l.getLeaseEnd(), java.time.temporal.ChronoUnit.DAYS));
            }
        }

        List<RentDtos.CoveredPeriod> covered = leaseService.coveredPeriodsForTenant(tenant.getId());
        Integer prepaidMonths = leaseOpt.map(l -> l.getPrepaidMonths()).orElse(0);
        Boolean depositReceived = leaseOpt.map(l -> l.isSecurityDepositReceived()).orElse(false);
        RentDtos.TenantDepositSummary depositSummary = buildDepositSummary(unit.getId());

        return new RentDtos.TenantPayContext(
                "tenant",
                prop.getId(), prop.getName(), prop.getOwnerName(), prop.getOwnerMomo(), prop.getCurrency(),
                unit.getId(), unit.getUnitNumber(),
                tenant.getId(), firstName,
                totalRent, paid, balance, pending,
                period, periodStart, due,
                computeDaysRemaining(due, prop.getTimezone(), unit.getGracePeriodDays()),
                status,
                tenancyStart, leaseEndDate, leaseTermMonths, monthNumber, leaseDaysRemaining,
                leaseOpt.map(l -> l.getNoticeGivenAt()).orElse(null),
                leaseOpt.map(l -> l.getNoticeEffectiveDate()).orElse(null),
                leaseOpt.map(l -> l.getNoticeReason()).orElse(null),
                // Deposit is one month of rent held from months paid — not unit.depositAmount (legacy 2×).
                prepaidMonths, depositReceived,
                Boolean.TRUE.equals(depositReceived) ? unit.getMonthlyAmount() : unit.getDepositAmount(),
                depositSummary,
                prop.getLateFeeType(), prop.getLateFeeAmount(),
                prop.getGracePeriodDays(), prop.getOverdueAfterDays(),
                prop.isPartialPaymentAllowed(), prop.getMinPaymentAmount(),
                recent,
                covered,
                List.of(),
                viewingConfigService.read().feeUgx(), viewingConfigService.read().paused());
    }

    private RentDtos.TenantPayContext buildUnitContext(RentUnit unit) {
        RentProperty prop  = unit.getProperty();
        RentTenant tenant  = unit.getActiveTenant();

        // Look up the active lease for this unit
        java.util.Optional<com.scanny.entity.RentLease> leaseOpt = (tenant != null)
                ? leaseService.findActiveLeaseForTenant(tenant.getId())
                : java.util.Optional.empty();

        LocalDate today = LocalDate.now(java.time.ZoneId.of(
                prop.getTimezone() != null ? prop.getTimezone() : "Africa/Kampala"));
        String period;
        LocalDate periodStart = null;
        if (leaseOpt.isPresent()) {
            var lease = leaseOpt.get();
            LocalDate cs = lease.currentCycleStart(today);
            periodStart = cs;
            period = (cs != null) ? LeaseService.toPeriodLabel(cs) : currentPeriod();
        } else {
            period = currentPeriod();
        }

        RentCharge charge = (tenant != null)
                ? chargeRepository.findByTenant_IdAndPeriodLabel(tenant.getId(), period).orElse(null)
                : null;

        long totalRent  = (charge != null) ? charge.getAmount()
                       : (tenant != null ? unit.getMonthlyAmount() : 0);
        long paid       = (charge != null) ? charge.getPaidAmount() : 0;
        long balance    = (charge != null) ? charge.getOutstandingAmount() : totalRent;
        long pending    = (charge != null) ? charge.getPendingAmount() : 0;
        LocalDate due  = (charge != null) ? charge.getDueDate()
                                          : unit.dueDateForPeriod(period);
        if (charge != null && charge.getPeriodStart() != null) {
            periodStart = charge.getPeriodStart();
        }
        String status  = (charge != null) ? charge.getStatus().name()
                       : (tenant != null ? "UNPAID" : null);

        List<RentDtos.PaymentSummary> recent = recentPayments(tenant, charge);
        String firstName = (tenant != null) ? firstWord(tenant.getName()) : null;

        // Lease context fields
        LocalDate tenancyStart = leaseOpt.map(l -> l.getActivationDate()).orElse(tenant != null ? tenant.getMoveInDate() : null);
        LocalDate leaseEndDate = leaseOpt.map(l -> l.getLeaseEnd()).orElse(tenant != null ? tenant.getLeaseEnd() : null);
        Integer leaseTermMonths = leaseOpt.map(l -> l.getTermMonths()).orElse(null);
        Integer monthNumber = leaseOpt.map(l -> l.currentMonthNumber(today)).orElse(null);
        Long leaseDaysRemaining = null;
        if (leaseOpt.isPresent()) {
            var l = leaseOpt.get();
            if (l.isCurrentlyActive()) {
                leaseDaysRemaining = today.until(l.getLeaseEnd(), java.time.temporal.ChronoUnit.DAYS);
            }
        }

        List<RentDtos.CoveredPeriod> covered = (tenant != null)
                ? leaseService.coveredPeriodsForTenant(tenant.getId())
                : List.of();
        Integer prepaidMonths = leaseOpt.map(l -> l.getPrepaidMonths()).orElse(tenant != null ? 0 : null);
        Boolean depositReceived = leaseOpt.map(l -> l.isSecurityDepositReceived()).orElse(tenant != null ? false : null);
        RentDtos.TenantDepositSummary depositSummary = buildDepositSummary(unit.getId());

        return new RentDtos.TenantPayContext(
                "unit",
                prop.getId(), prop.getName(), prop.getOwnerName(), prop.getOwnerMomo(), prop.getCurrency(),
                unit.getId(), unit.getUnitNumber(),
                tenant != null ? tenant.getId() : null,
                firstName,
                totalRent, paid, balance, pending,
                period, periodStart, due,
                tenant != null
                        ? computeDaysRemaining(due, prop.getTimezone(), unit.getGracePeriodDays())
                        : null,
                status,
                tenancyStart, leaseEndDate, leaseTermMonths, monthNumber, leaseDaysRemaining,
                leaseOpt.map(l -> l.getNoticeGivenAt()).orElse(null),
                leaseOpt.map(l -> l.getNoticeEffectiveDate()).orElse(null),
                leaseOpt.map(l -> l.getNoticeReason()).orElse(null),
                // Deposit is one month of rent held from months paid — not unit.depositAmount (legacy 2×).
                prepaidMonths, depositReceived,
                Boolean.TRUE.equals(depositReceived) ? unit.getMonthlyAmount() : unit.getDepositAmount(),
                depositSummary,
                prop.getLateFeeType(), prop.getLateFeeAmount(),
                prop.getGracePeriodDays(), prop.getOverdueAfterDays(),
                prop.isPartialPaymentAllowed(), prop.getMinPaymentAmount(),
                recent,
                covered,
                List.of(),
                viewingConfigService.read().feeUgx(), viewingConfigService.read().paused());
    }

    private RentDtos.TenantPayContext buildPropertyContext(RentProperty prop) {
        List<RentUnit> units = unitRepository.findByProperty_IdOrderByUnitNumberAsc(prop.getId());
        // Only show vacant units with their details (bedrooms, bathrooms, amenities)
        List<RentDtos.UnitPickOption> options = units.stream()
                .filter(u -> u.getActiveTenant() == null)  // Only vacant units
                .map(u -> new RentDtos.UnitPickOption(
                        u.getId(), u.getUnitNumber(), u.getFloor(),
                        u.getMonthlyAmount(), false, // occupied is always false now
                        u.getBedrooms(), u.getBathrooms(), u.getAmenities()))
                .toList();

        // No unit selected yet — balance/days fields are null at property level
        return new RentDtos.TenantPayContext(
                "property",
                prop.getId(), prop.getName(), prop.getOwnerName(), prop.getOwnerMomo(), prop.getCurrency(),
                null, null, null, null,
                null, null, null, null,
                currentPeriod(), null, null, null,
                null, null, null, null, null, null,
                null, null, null,
                null, null, null,
                null,
                prop.getLateFeeType(), prop.getLateFeeAmount(),
                prop.getGracePeriodDays(), prop.getOverdueAfterDays(),
                prop.isPartialPaymentAllowed(), prop.getMinPaymentAmount(),
                List.of(), List.of(), options,
                viewingConfigService.read().feeUgx(), viewingConfigService.read().paused());
    }

    /** Live deposit ledger for tenant/unit pay pages (no manager identity exposed). */
    private RentDtos.TenantDepositSummary buildDepositSummary(String unitId) {
        if (unitId == null || unitId.isBlank()) return null;
        long received = depositLedgerRepository.sumByUnitIdAndEntryType(unitId, "RECEIVED");
        long refunded = depositLedgerRepository.sumByUnitIdAndEntryType(unitId, "REFUND");
        long deducted = depositLedgerRepository.sumByUnitIdAndEntryType(unitId, "DEDUCTION");
        long held = depositLedgerRepository.sumHeldByUnitId(unitId);
        if (received <= 0 && refunded <= 0 && deducted <= 0) {
            return null;
        }
        String status;
        if (held <= 0 && refunded > 0) {
            status = "REFUNDED";
        } else if (held > 0 && (refunded > 0 || deducted > 0) && held < received) {
            status = "PARTIAL";
        } else if (held > 0) {
            status = "HELD";
        } else {
            status = "NONE";
        }
        List<RentDtos.TenantDepositEvent> events = depositLedgerRepository
                .findByUnitIdOrderByCreatedAtDesc(unitId).stream()
                .map(e -> new RentDtos.TenantDepositEvent(
                        e.getEntryType(),
                        e.getAmount(),
                        e.getNote(),
                        e.getCreatedAt()))
                .toList();
        return new RentDtos.TenantDepositSummary(held, received, refunded, deducted, status, events);
    }

    // ── Initiate payment ──────────────────────────────────────────────────────

    /**
     * Creates a pending {@link RentPayment} and calls the MoMo gateway.
     *
     * <p>Security rules enforced here (never trusted from the client):
     * <ul>
     *   <li>If {@code chargeId} is provided, it must belong to the unit resolved
     *       from {@code token}/{@code unitId} — prevents cross-tenant payment.</li>
     *   <li>{@code amount} must be {@code > 0} and {@code <= outstanding}.</li>
     *   <li>If {@code partialPaymentAllowed = false} on the property, the amount
     *       must equal the full outstanding balance.</li>
     *   <li>If {@code minPaymentAmount > 0}, the amount must meet the floor.</li>
     * </ul>
     *
     * @param token    pay-page token (property / unit / tenant QR)
     * @param unitId   required when token is property-level
     * @param chargeId optional — client may supply the charge ID it resolved earlier
     * @param req      phone, name, optional amount
     */
    @Transactional
    public RentDtos.InitiateRentPaymentResponse initiatePayment(
            String token,
            String unitId,
            Long chargeId,
            RentDtos.InitiateRentPaymentRequest req) {

        // 1. Resolve the unit first (needed for chargeId security check)
        RentUnit unit = resolveUnit(token, unitId);
        RentProperty property = unit.getProperty();

        if (req.periodLabels() != null && !req.periodLabels().isEmpty()) {
            return initiateMultiPeriodPayment(unit, req);
        }

        // 2. Resolve or auto-create the charge — verify it belongs to this unit.
        //    When payAhead=true the tenant is paying for the NEXT period.
        boolean payAhead = Boolean.TRUE.equals(req.payAhead());
        RentCharge unlocked = payAhead
                ? resolveOrCreateNextPeriodCharge(unit)
                : resolveOrCreateCharge(unit, chargeId);

        // Lock the charge so concurrent initiates cannot each reserve the full balance.
        RentCharge charge = chargeRepository.findByIdForUpdate(unlocked.getId())
                .orElseThrow(() -> new ApiException(404, "Charge not found"));

        long outstanding = charge.getOutstandingAmount();
        long available = charge.getAvailableToPay(); // outstanding − pending
        if (outstanding <= 0) {
            throw new ApiException(400, payAhead
                    ? "Next period is already fully paid"
                    : "This charge is already fully paid");
        }
        if (available <= 0) {
            throw new ApiException(400,
                    "A payment for this period is already in progress. "
                    + "Wait for it to finish or fail before starting another.");
        }

        // 3. Determine and validate the requested amount (server-side — never trust client)
        long requestedAmount = (req.amount() != null) ? req.amount() : available;

        if (requestedAmount <= 0) {
            throw new ApiException(400, "Payment amount must be greater than zero");
        }
        if (requestedAmount > available) {
            throw new ApiException(400,
                    "Payment amount " + requestedAmount
                    + " exceeds available balance " + available
                    + " (outstanding " + outstanding
                    + ", pending " + charge.getPendingAmount() + ")");
        }
        if (!property.isPartialPaymentAllowed() && requestedAmount < outstanding) {
            throw new ApiException(400,
                    "Partial payments are not allowed for this property. "
                    + "Please pay the full balance of " + outstanding + " " + property.getCurrency());
        }
        long minAmount = property.getMinPaymentAmount();
        if (minAmount > 0 && requestedAmount < minAmount && requestedAmount < available) {
            throw new ApiException(400,
                    "Minimum payment is " + minAmount + " " + property.getCurrency());
        }

        String transactionRef = generateTransactionRef();
        String period = charge.getPeriodLabel();
        long platformFee = Math.max(0L, property.getPlatformFeeOverride());
        long chargeTotal = requestedAmount + platformFee;

        // 4. Create pending payment record (rent portion separate from platform fee)
        long mgmtFee = property.computeManagementFee(requestedAmount);
        long platCut = property.computePlatformCut(mgmtFee);
        RentPayment payment = new RentPayment();
        payment.setCharge(charge);
        payment.setTransactionRef(transactionRef);
        payment.setAmount(requestedAmount);
        payment.setPlatformFeeAmount(platformFee);
        payment.setManagementFeeAmount(mgmtFee);
        payment.setPlatformCutAmount(platCut);
        payment.setCurrency(property.getCurrency());
        payment.setPaymentMethod(RentPaymentMethod.MOMO);
        payment.setStatus(RentPaymentStatus.Pending);
        payment.setCreatedAt(Instant.now());
        paymentRepository.save(payment);

        // 5. Call gateway for rent + platform fee
        PaymentDtos.InitiateResponse gatewayResponse;
        try {
            gatewayResponse = paymentGatewayService.initiate(new PaymentDtos.InitiateRequest(
                    PaymentContext.RENT,
                    transactionRef,
                    req.paymentMethod(),
                    (int) chargeTotal,
                    property.getCurrency(),
                    req.customerPhone().trim(),
                    req.customerName() != null ? req.customerName().trim() : "",
                    null,   // businessId — rent has no Scanny business entity
                    "Rent — " + unit.getUnitNumber() + " · " + period
            ));
        } catch (Exception e) {
            log.error("[Rent] Gateway error for {}: {}", transactionRef, e.getMessage());
            payment.setStatus(RentPaymentStatus.Failed);
            payment.setFailedAt(Instant.now());
            payment.setFailureReason(e.getMessage());
            paymentRepository.save(payment);
            throw new ApiException(502, "Could not start payment: " + e.getMessage());
        }

        return new RentDtos.InitiateRentPaymentResponse(
                true,
                gatewayResponse.message(),
                transactionRef,
                gatewayResponse.paymentId(),
                property.getOwnerMomo(),
                chargeTotal,
                property.getCurrency(),
                period,
                List.of(period));
    }

    // ── Multi-period payments (arrears + advance months) ──────────────────────

    /** How many future months a tenant may pay ahead of the current cycle. */
    static final int MAX_ADVANCE_MONTHS = 12;

    /** One payable rent period; {@code charge} is null until the first payment creates it. */
    private record PeriodPlan(
            String label,
            LocalDate start,
            LocalDate due,
            long amount,
            RentCharge charge,
            String kind,
            /** Month falls after the lease end — paying it renews the lease. */
            boolean renewsLease) {

        long outstanding() { return charge != null ? charge.getOutstandingAmount() : amount; }
        long pending()     { return charge != null ? charge.getPendingAmount() : 0L; }
        long available()   { return Math.max(0L, outstanding() - pending()); }
        LocalDate sortKey() { return start != null ? start : due; }
    }

    /**
     * Every period the tenant can still pay, oldest first: unpaid past months
     * (ARREARS), the running cycle (CURRENT), and up to {@link #MAX_ADVANCE_MONTHS}
     * future months (ADVANCE).
     */
    private List<PeriodPlan> planPeriods(RentUnit unit) {
        return planPeriodsFull(unit).periods();
    }

    /** Payable months plus the lease they attach to and why renewal is blocked, if it is. */
    private record PlanResult(
            List<PeriodPlan> periods, com.scanny.entity.RentLease lease, String renewalBlocked) {}

    private PlanResult planPeriodsFull(RentUnit unit) {
        RentTenant tenant = unit.getActiveTenant();
        if (tenant == null) {
            throw new ApiException(400, "No active tenant in unit " + unit.getUnitNumber());
        }
        RentProperty prop = unit.getProperty();
        LocalDate today = LocalDate.now(ZoneId.of(
                prop.getTimezone() != null ? prop.getTimezone() : "Africa/Kampala"));

        Map<String, RentCharge> byLabel = new java.util.HashMap<>();
        for (RentCharge c : chargeRepository.findByTenant_IdOrderByDueDateDesc(tenant.getId())) {
            if ("RENT".equals(c.getChargeType())) byLabel.putIfAbsent(c.getPeriodLabel(), c);
        }

        Map<String, PeriodPlan> plans = new java.util.LinkedHashMap<>();
        // The ACTIVE lease, or the latest expired one when the tenant is still in the unit.
        var leaseOpt = leaseService.findRenewableLeaseForTenant(tenant.getId());
        com.scanny.entity.RentLease planLease = null;
        String renewalBlocked = null;

        if (leaseOpt.isPresent()) {
            var lease = leaseOpt.get();
            planLease = lease;
            int term = lease.getTermMonths();
            int cur = LeaseService.cycleNumberOn(lease, today);
            LocalDate noticeDate = lease.getNoticeEffectiveDate();

            // Paying past the lease end renews it automatically — unless the manager has
            // given notice, or the lease lapsed so long ago that a person must step in.
            boolean lapsed = cur - term > LeaseService.MAX_HOLDOVER_MONTHS;
            if (noticeDate != null) renewalBlocked = "NOTICE";
            else if (lapsed) renewalBlocked = "LAPSED";

            int last = cur + MAX_ADVANCE_MONTHS;
            for (int n = 1; n <= last; n++) {
                boolean beyond = n > term;
                // Lapsed leases take no more rent; a noticed tenant may still pay up to the
                // move-out date, but those months do not renew the lease.
                if (beyond && lapsed) break;
                LocalDate start = lease.cycleStart(n);
                // Nothing can be paid for months at or after the move-out date.
                if (noticeDate != null && !start.isBefore(noticeDate)) break;
                String label = LeaseService.toPeriodLabel(start);
                RentCharge charge = byLabel.get(label);
                if (isSettled(charge)) continue;
                // Past in-term cycles with no charge were never billed — don't invent arrears.
                // Past months after the lease end are holdover rent and are owed.
                if (charge == null && n < cur && !beyond) continue;
                long amount = charge != null ? charge.getAmount()
                        : beyond && unit.getMonthlyAmount() > 0 ? unit.getMonthlyAmount()
                        : lease.getMonthlyAmountSnapshot();
                String kind = n < cur ? "ARREARS" : n == cur ? "CURRENT" : "ADVANCE";
                plans.put(label, new PeriodPlan(
                        label, start, lease.cycleDueDate(n), amount, charge, kind,
                        beyond && renewalBlocked == null));
            }
        } else {
            YearMonth now = YearMonth.now();
            for (int i = 0; i <= MAX_ADVANCE_MONTHS; i++) {
                String label = now.plusMonths(i).toString();
                RentCharge charge = byLabel.get(label);
                if (isSettled(charge)) continue;
                long amount = charge != null ? charge.getAmount() : unit.getMonthlyAmount();
                LocalDate due = charge != null ? charge.getDueDate() : unit.dueDateForPeriod(label);
                plans.put(label, new PeriodPlan(label, null, due, amount, charge, i == 0 ? "CURRENT" : "ADVANCE", false));
            }
        }

        // Older unpaid charges that don't map onto a lease cycle (legacy / manual).
        for (RentCharge c : byLabel.values()) {
            if (plans.containsKey(c.getPeriodLabel()) || isSettled(c)) continue;
            if (c.getDueDate() != null && c.getDueDate().isBefore(today)) {
                plans.put(c.getPeriodLabel(), new PeriodPlan(
                        c.getPeriodLabel(), c.getPeriodStart(), c.getDueDate(),
                        c.getAmount(), c, "ARREARS", false));
            }
        }

        List<PeriodPlan> sorted = plans.values().stream()
                .sorted(java.util.Comparator.comparing(
                        PeriodPlan::sortKey, java.util.Comparator.nullsLast(java.util.Comparator.naturalOrder())))
                .toList();
        return new PlanResult(sorted, planLease, renewalBlocked);
    }

    private static boolean isSettled(RentCharge charge) {
        return charge != null
                && (charge.getStatus() == RentChargeStatus.PAID
                    || charge.getStatus() == RentChargeStatus.WAIVED
                    || charge.getOutstandingAmount() <= 0);
    }

    /** What the tenant can pay right now, for the pay page's month picker. */
    @Transactional(readOnly = true)
    public RentDtos.PayablePeriodsResponse listPayablePeriods(String token, String unitId) {
        RentUnit unit = resolveUnit(token, unitId);
        String currency = unit.getProperty().getCurrency();
        PlanResult plan = planPeriodsFull(unit);
        List<RentDtos.PayablePeriod> out = plan.periods().stream()
                .map(p -> {
                    boolean paidSome = p.charge() != null && p.charge().getPaidAmount() > 0;
                    String status = paidSome ? "PARTIAL"
                            : p.kind().equals("ARREARS") ? "OVERDUE"
                            : p.kind().equals("ADVANCE") ? "UPCOMING"
                            : "UNPAID";
                    return new RentDtos.PayablePeriod(
                            p.label(), p.start(), p.due(), p.amount(), p.outstanding(), p.pending(),
                            status, p.kind(), p.available() > 0, p.renewsLease());
                })
                .toList();
        var lease = plan.lease();
        return new RentDtos.PayablePeriodsResponse(
                currency, out,
                lease != null ? lease.getLeaseEnd() : null,
                lease != null ? lease.getStatus().name() : null,
                plan.renewalBlocked(),
                lease != null ? lease.getNoticeEffectiveDate() : null);
    }

    /**
     * One mobile-money prompt for several months: the requested periods must be the
     * oldest payable ones, in order (arrears first), and each is paid in full. One
     * {@link RentPayment} row is created per charge, tied together by a group ref.
     */
    private RentDtos.InitiateRentPaymentResponse initiateMultiPeriodPayment(
            RentUnit unit, RentDtos.InitiateRentPaymentRequest req) {
        RentProperty property = unit.getProperty();
        RentTenant tenant = unit.getActiveTenant();
        List<String> wanted = req.periodLabels().stream().map(String::trim).toList();
        if (wanted.stream().distinct().count() != wanted.size()) {
            throw new ApiException(400, "Each month can only be selected once");
        }

        List<PeriodPlan> plans = planPeriods(unit);
        if (wanted.size() > plans.size()) {
            throw new ApiException(400, "One or more selected months cannot be paid yet");
        }
        for (int i = 0; i < wanted.size(); i++) {
            PeriodPlan plan = plans.get(i);
            if (!plan.label().equals(wanted.get(i))) {
                throw new ApiException(400,
                        "Pay the oldest unpaid month first — " + plan.label() + " must be included");
            }
            if (plan.available() <= 0) {
                throw new ApiException(400,
                        "A payment for " + plan.label() + " is already in progress. "
                        + "Wait for it to finish or fail before starting another.");
            }
        }

        // Optional custom amount: pay only part of the selected months, oldest month first.
        // Null means pay every selected month in full.
        long selectedAvailable = 0;
        for (int i = 0; i < wanted.size(); i++) selectedAvailable += plans.get(i).available();
        Long customAmount = req.amount();
        if (customAmount != null && customAmount >= selectedAvailable) customAmount = null; // same as paying in full
        if (customAmount != null) {
            if (!property.isPartialPaymentAllowed()) {
                throw new ApiException(400,
                        "Partial payments are not allowed for this property. "
                        + "Please pay the full " + selectedAvailable + " " + property.getCurrency());
            }
            long minAmount = property.getMinPaymentAmount();
            if (minAmount > 0 && customAmount < minAmount) {
                throw new ApiException(400, "Minimum payment is " + minAmount + " " + property.getCurrency());
            }
        }
        long remainingToAllocate = customAmount != null ? customAmount : Long.MAX_VALUE;
        List<String> touched = new java.util.ArrayList<>();

        var leaseOpt = leaseService.findRenewableLeaseForTenant(tenant.getId());
        String baseRef = generateTransactionRef();
        List<RentPayment> payments = new java.util.ArrayList<>();
        long platformFee = Math.max(0L, property.getPlatformFeeOverride());
        long total = 0;
        for (int i = 0; i < wanted.size(); i++) {
            if (remainingToAllocate <= 0) break; // custom amount already fully allocated
            PeriodPlan plan = plans.get(i);
            RentCharge charge = plan.charge() != null
                    ? chargeRepository.findByIdForUpdate(plan.charge().getId())
                            .orElseThrow(() -> new ApiException(404, "Charge not found"))
                    : createPeriodCharge(unit, tenant, plan, leaseOpt.orElse(null));
            long amount = Math.min(charge.getAvailableToPay(), remainingToAllocate); // outstanding − pending, re-read under lock
            if (amount <= 0) {
                throw new ApiException(400, "A payment for " + plan.label() + " is already in progress.");
            }
            // Platform fee is charged once on the first payment of the group.
            long feeOnThis = (i == 0) ? platformFee : 0L;
            long mgmtFee = property.computeManagementFee(amount);
            long platCut = property.computePlatformCut(mgmtFee);

            RentPayment payment = new RentPayment();
            payment.setCharge(charge);
            payment.setTransactionRef(i == 0 ? baseRef : baseRef + "-" + (i + 1));
            payment.setPaymentGroupRef(baseRef);
            payment.setAmount(amount);
            payment.setPlatformFeeAmount(feeOnThis);
            payment.setManagementFeeAmount(mgmtFee);
            payment.setPlatformCutAmount(platCut);
            payment.setCurrency(property.getCurrency());
            payment.setPaymentMethod(RentPaymentMethod.MOMO);
            payment.setStatus(RentPaymentStatus.Pending);
            payment.setCreatedAt(Instant.now());
            paymentRepository.save(payment);
            payments.add(payment);
            total += amount + feeOnThis;
            touched.add(plan.label());
            if (customAmount != null) remainingToAllocate -= amount;
        }

        String periods = String.join(", ", touched);
        PaymentDtos.InitiateResponse gatewayResponse;
        try {
            gatewayResponse = paymentGatewayService.initiate(new PaymentDtos.InitiateRequest(
                    PaymentContext.RENT,
                    baseRef,
                    req.paymentMethod(),
                    Math.toIntExact(total),
                    property.getCurrency(),
                    req.customerPhone().trim(),
                    req.customerName() != null ? req.customerName().trim() : "",
                    null,
                    "Rent — " + unit.getUnitNumber() + " · " + periods
            ));
        } catch (Exception e) {
            log.error("[Rent] Gateway error for {}: {}", baseRef, e.getMessage());
            for (RentPayment p : payments) {
                p.setStatus(RentPaymentStatus.Failed);
                p.setFailedAt(Instant.now());
                p.setFailureReason(e.getMessage());
                paymentRepository.save(p);
            }
            throw new ApiException(502, "Could not start payment: " + e.getMessage());
        }

        return new RentDtos.InitiateRentPaymentResponse(
                true,
                gatewayResponse.message(),
                baseRef,
                gatewayResponse.paymentId(),
                property.getOwnerMomo(),
                total,
                property.getCurrency(),
                periods,
                touched);
    }

    /** Creates the charge row for a period that hasn't been billed yet (advance months). */
    private RentCharge createPeriodCharge(
            RentUnit unit, RentTenant tenant, PeriodPlan plan, com.scanny.entity.RentLease lease) {
        RentCharge c = new RentCharge();
        c.setTenant(tenant);
        c.setUnit(unit);
        if (lease != null) c.setLease(lease);
        c.setAmount(plan.amount());
        c.setCurrency(unit.getProperty().getCurrency());
        c.setPeriodLabel(plan.label());
        c.setPeriodStart(plan.start());
        c.setDueDate(plan.due());
        c.setStatus(RentChargeStatus.UNPAID);
        c.setCreatedAt(Instant.now());
        c.setCreatedBy("tenant-pay");
        if ("ADVANCE".equals(plan.kind())) c.setNotes("Paid in advance by tenant");
        return chargeRepository.save(c);
    }

    // ── Complete payment (gateway callback) ───────────────────────────────────

    /**
     * Called by {@code PaymentIntentService.onPaid} via the RENT context case.
     *
     * <p>Idempotency and double-processing prevention:
     * <ol>
     *   <li>Acquires a pessimistic write lock on the payment row before reading
     *       its status — prevents two concurrent webhook deliveries from both
     *       marking the payment Completed.</li>
     *   <li>If the row is already {@code Completed} it returns immediately
     *       without re-sending receipts.</li>
     * </ol>
     *
     * @param transactionRef gateway transaction reference
     * @param confirmedAmount amount confirmed by the gateway (minor units).
     *                        Pass {@code null} if the gateway callback doesn't
     *                        include amount (will skip amount verification).
     */
    @Transactional
    public void completePayment(String transactionRef, Integer confirmedAmount) {
        // Lock every row settled by this prompt (one row normally; several when one
        // payment covers multiple months) — prevents concurrent completion.
        List<RentPayment> group = paymentRepository.findGroupByRefForUpdate(transactionRef);

        if (group.isEmpty()) {
            log.warn("[Rent] completePayment: no payment found for ref {}", transactionRef);
            return;
        }

        List<RentPayment> toComplete = group.stream()
                .filter(p -> p.getStatus() != RentPaymentStatus.Completed)
                .toList();

        // Idempotent — already processed
        if (toComplete.isEmpty()) {
            log.debug("[Rent] completePayment: already completed for ref {}", transactionRef);
            return;
        }

        // Verify the gateway-confirmed amount matches rent portions + platform fees
        long expected = toComplete.stream().mapToLong(RentPayment::getTotalCharged).sum();
        if (confirmedAmount != null && confirmedAmount != expected) {
            log.error("[Rent] Amount mismatch for {}: recorded={} confirmed={}",
                    transactionRef, expected, confirmedAmount);
            // Mark failed — do not credit an amount we didn't expect
            for (RentPayment p : toComplete) {
                p.setStatus(RentPaymentStatus.Failed);
                p.setFailedAt(Instant.now());
                p.setFailureReason("Amount mismatch: expected " + expected
                        + ", gateway confirmed " + confirmedAmount);
                paymentRepository.save(p);
            }
            return;
        }

        List<String> periods = new java.util.ArrayList<>();
        RentCharge firstCharge = null;
        java.util.Set<String> leaseIds = new java.util.LinkedHashSet<>();
        for (RentPayment payment : toComplete) {
            payment.setStatus(RentPaymentStatus.Completed);
            payment.setPaidAt(Instant.now());
            paymentRepository.save(payment);

            // Reload charge with payments to recompute status correctly
            RentCharge charge = chargeRepository.findById(payment.getCharge().getId()).orElse(null);
            if (charge != null) {
                chargeService.recomputeStatus(charge);
                periods.add(charge.getPeriodLabel());
                if (firstCharge == null) firstCharge = charge;
                if (charge.getLease() != null) leaseIds.add(charge.getLease().getId());
            }
            publishRentAccountingEvent(payment);
        }

        // Paying for months past the lease end renews the lease automatically.
        for (String leaseId : leaseIds) {
            try {
                leaseService.autoRenewForPaidCycles(leaseId);
            } catch (RuntimeException e) {
                log.error("[Rent] Auto-renew failed for lease {}: {}", leaseId, e.getMessage(), e);
            }
        }
        if (firstCharge != null) {
            // One receipt for the whole prompt, listing every month it covered.
            sendPaymentReceipts(toComplete.get(0), firstCharge, expected, String.join(", ", periods));
        }
    }

    /**
     * Side effects after a rent payment is completed (gateway or manual):
     * accounting event, tenant/owner receipt, and lease auto-renew when applicable.
     */
    @Transactional
    public void afterPaymentCompleted(RentPayment payment) {
        if (payment == null) return;
        publishRentAccountingEvent(payment);
        RentCharge charge = payment.getCharge();
        if (charge != null) {
            if (charge.getLease() != null) {
                try {
                    leaseService.autoRenewForPaidCycles(charge.getLease().getId());
                } catch (RuntimeException e) {
                    log.error("[Rent] Auto-renew failed for lease {}: {}",
                            charge.getLease().getId(), e.getMessage(), e);
                }
            }
            sendPaymentReceipts(payment, charge, payment.getTotalCharged(), charge.getPeriodLabel());
        }
    }

    private void publishRentAccountingEvent(RentPayment payment) {

        // ── Accounting event ──────────────────────────────────────────────────
        try {
            RentCharge chg    = chargeRepository.findById(payment.getCharge().getId()).orElse(null);
            long gross        = payment.getTotalCharged();
            long platformFee  = payment.getPlatformFeeAmount() + payment.getPlatformCutAmount();
            long net          = Math.max(0L, gross - platformFee);
            String propId     = chg != null && chg.getUnit() != null
                    && chg.getUnit().getProperty() != null
                    ? chg.getUnit().getProperty().getId() : null;
            String tenantId   = chg != null && chg.getTenant() != null
                    ? chg.getTenant().getId() : null;
            accountingEventPublisher.publish(new AccountingEvent(
                    "RENT_PAYMENT:" + payment.getTransactionRef(),
                    "RENT_PAYMENT_RECEIVED",
                    "RENT",
                    payment.getTransactionRef(),
                    gross, platformFee, net,
                    0L, 0L, 0L,
                    null, propId, tenantId, null,
                    payment.getPaymentMethod() != null ? payment.getPaymentMethod().name() : "MOMO",
                    "Rent payment — " + payment.getTransactionRef(),
                    null
            ));
        } catch (Exception ex) {
            log.error("[Accounting] Failed to publish rent payment event {}: {}",
                    payment.getTransactionRef(), ex.getMessage(), ex);
        }
    }

    /**
     * Backward-compatible overload — called when confirmed amount is not available.
     */
    @Transactional
    public void completePayment(String transactionRef) {
        completePayment(transactionRef, null);
    }

    /**
     * Sends a WhatsApp receipt to the tenant and a collection alert to the
     * landlord / property owner. Both are best-effort — failures are logged but
     * do not roll back the payment.
     */
    private void sendPaymentReceipts(
            RentPayment payment, RentCharge charge, long totalAmount, String period) {
        try {
            RentUnit unit        = charge.getUnit();
            RentTenant tenant    = charge.getTenant();
            RentProperty property = unit.getProperty();

            String amount  = String.format(Locale.US, "%,d %s", totalAmount, payment.getCurrency());
            String txnRef  = payment.getTransactionRef();
            String unitNum = unit.getUnitNumber();
            String propName = property.getName();

            // ── Tenant receipt ────────────────────────────────────────────────
            if (tenant.getPhone() != null && !tenant.getPhone().isBlank()) {
                String tenantMsg = String.format(
                    "✅ Rent paid — %s\n" +
                    "Unit %s\n" +
                    "Period: %s\n" +
                    "Amount: %s\n" +
                    "Ref: %s\n" +
                    "Thank you!",
                    propName, unitNum, period, amount, txnRef
                );
                outboxService.enqueueWhatsapp(tenant.getPhone(), tenantMsg);
            }

            // ── Landlord / owner alert ────────────────────────────────────────
            if (property.getOwnerMomo() != null && !property.getOwnerMomo().isBlank()) {
                String ownerMsg = String.format(
                    "🏠 Rent received — %s\n" +
                    "Tenant: %s, Unit %s\n" +
                    "Period: %s\n" +
                    "Amount: %s\n" +
                    "Ref: %s",
                    propName, tenant.getName(), unitNum, period, amount, txnRef
                );
                // Owner MoMo is their payment number; if they have a separate
                // account phone, use that — fall back to ownerMomo as contact.
                String ownerPhone = property.getOwnerAccount() != null
                        && property.getOwnerAccount().getPhone() != null
                        && !property.getOwnerAccount().getPhone().isBlank()
                        ? property.getOwnerAccount().getPhone()
                        : property.getOwnerMomo();
                outboxService.enqueueWhatsapp(ownerPhone, ownerMsg);
            }
        } catch (Exception e) {
            log.warn("[Rent] Failed to enqueue payment receipt WhatsApp messages for {}: {}",
                    payment.getTransactionRef(), e.getMessage());
        }
    }

    /**
     * Called by {@code PaymentIntentService.onFailed}.
     */
    @Transactional
    public void failPayment(String transactionRef, String reason) {
        // A multi-month payment fails (and releases its reserved balances) as one.
        for (RentPayment payment : paymentRepository.findGroupByRefForUpdate(transactionRef)) {
            if (payment.getStatus() == RentPaymentStatus.Completed) continue;
            payment.setStatus(RentPaymentStatus.Failed);
            payment.setFailedAt(Instant.now());
            payment.setFailureReason(reason);
            paymentRepository.save(payment);
        }
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    /**
     * Resolves the charge to pay against, given the already-resolved unit.
     *
     * <p>Security: when the client supplies a {@code chargeId}, we verify it
     * belongs to the current active tenant of this unit — a tenant cannot pay
     * another unit's charge even if they guessed the charge ID.
     */
    private RentCharge resolveOrCreateCharge(RentUnit unit, Long chargeId) {
        RentTenant tenant = unit.getActiveTenant();
        if (tenant == null) {
            throw new ApiException(400, "No active tenant in unit " + unit.getUnitNumber());
        }

        if (chargeId != null) {
            RentCharge charge = chargeService.requireCharge(chargeId);
            // Security check — charge must belong to this unit's active tenant
            if (!charge.getUnit().getId().equals(unit.getId())
                    || !charge.getTenant().getId().equals(tenant.getId())) {
                throw new ApiException(403, "Charge does not belong to this unit");
            }
            return charge;
        }

        // Same label the pay page shows: the running lease cycle's start month.
        String period = leaseService.findActiveLeaseForTenant(tenant.getId())
                .map(l -> l.currentCycleStart(LocalDate.now(ZoneId.of(
                        unit.getProperty().getTimezone() != null
                                ? unit.getProperty().getTimezone() : "Africa/Kampala"))))
                .map(LeaseService::toPeriodLabel)
                .orElseGet(this::currentPeriod);
        return chargeRepository.findByTenant_IdAndPeriodLabel(tenant.getId(), period)
                .orElseGet(() -> {
                    // Auto-create charge if none exists (prevents blocking payment)
                    RentCharge autoCharge = new RentCharge();
                    autoCharge.setTenant(tenant);
                    autoCharge.setUnit(unit);
                    autoCharge.setAmount(unit.getMonthlyAmount());
                    autoCharge.setCurrency(unit.getProperty().getCurrency());
                    autoCharge.setPeriodLabel(period);
                    autoCharge.setDueDate(unit.dueDateForPeriod(period));
                    autoCharge.setStatus(RentChargeStatus.UNPAID);
                    autoCharge.setCreatedAt(Instant.now());
                    return chargeRepository.save(autoCharge);
                });
    }

    /**
     * Finds or auto-creates a charge for the <em>next</em> rent period so a
     * tenant can pay ahead before the cycle starts.
     */
    private RentCharge resolveOrCreateNextPeriodCharge(RentUnit unit) {
        RentTenant tenant = unit.getActiveTenant();
        if (tenant == null) {
            throw new ApiException(400, "No active tenant in unit " + unit.getUnitNumber());
        }
        String nextPeriod = YearMonth.now().plusMonths(1).toString(); // e.g. "2026-12"
        return chargeRepository.findByTenant_IdAndPeriodLabel(tenant.getId(), nextPeriod)
                .orElseGet(() -> {
                    RentCharge c = new RentCharge();
                    c.setTenant(tenant);
                    c.setUnit(unit);
                    c.setAmount(unit.getMonthlyAmount());
                    c.setCurrency(unit.getProperty().getCurrency());
                    c.setPeriodLabel(nextPeriod);
                    c.setDueDate(unit.dueDateForPeriod(nextPeriod));
                    c.setStatus(RentChargeStatus.UNPAID);
                    c.setCreatedAt(Instant.now());
                    return chargeRepository.save(c);
                });
    }

    /**
     * Resolves the unit from a token or explicit unitId.
     * Also handles tenant pay tokens — resolves to the tenant's unit.
     */
    private RentUnit resolveUnit(String token, String unitId) {
        if (unitId != null && !unitId.isBlank()) {
            return unitRepository.findById(unitId)
                    .orElseThrow(() -> new ApiException(404, "Unit not found: " + unitId));
        }
        // Try unit QR token first
        var unitOpt = unitRepository.findByQrToken(token);
        if (unitOpt.isPresent()) return unitOpt.get();
        // Try tenant pay token
        var tenantOpt = tenantRepository.findByPayToken(token);
        if (tenantOpt.isPresent()) return tenantOpt.get().getUnit();
        throw new ApiException(400, "Unit ID required for property-level QR payments");
    }

    private String currentPeriod() {
        return YearMonth.now().toString(); // "2026-11"
    }

    private String generateTransactionRef() {
        return "RENT-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12).toUpperCase();
    }

    /**
     * Computes the signed number of days between today (in the property's
     * timezone) and the charge due date, adjusted for the grace period.
     *
     * <ul>
     *   <li>Positive → days still remaining before the charge becomes overdue.</li>
     *   <li>Zero     → last day of grace period (due today).</li>
     *   <li>Negative → number of days the charge is overdue.</li>
     * </ul>
     *
     * @param dueDate         the charge due date
     * @param ianaTimezone    IANA zone id string, e.g. "Africa/Kampala"
     * @param gracePeriodDays extra days after due date before OVERDUE status
     */
    private static Integer computeDaysRemaining(
            LocalDate dueDate, String ianaTimezone, int gracePeriodDays) {
        if (dueDate == null) return null;
        ZoneId zone;
        try {
            zone = ZoneId.of(ianaTimezone != null ? ianaTimezone : "Africa/Kampala");
        } catch (Exception e) {
            zone = ZoneId.of("Africa/Kampala");
        }
        LocalDate today = LocalDate.now(zone);
        LocalDate overdueDate = dueDate.plusDays(gracePeriodDays);
        return (int) ChronoUnit.DAYS.between(today, overdueDate);
    }

    /**
     * Returns all payments for this tenant across every charge (Completed + Pending),
     * newest first, with multi-month payments collapsed by {@code paymentGroupRef}
     * into a single receipt carrying the full combined amount and all covered periods.
     */
    private List<RentDtos.PaymentSummary> recentPayments(RentTenant tenant, RentCharge charge) {
        List<RentPayment> raw;
        if (tenant != null) {
            raw = paymentRepository.findRecentByTenantId(
                    tenant.getId(), org.springframework.data.domain.PageRequest.of(0, 200));
        } else if (charge != null && charge.getPayments() != null) {
            raw = charge.getPayments().stream()
                    .filter(p -> p.getStatus() == RentPaymentStatus.Completed
                            || p.getStatus() == RentPaymentStatus.Pending)
                    .sorted((a, b) -> {
                        Instant at = a.getPaidAt() != null ? a.getPaidAt() : a.getCreatedAt();
                        Instant bt = b.getPaidAt() != null ? b.getPaidAt() : b.getCreatedAt();
                        if (at == null && bt == null) return 0;
                        if (at == null) return 1;
                        if (bt == null) return -1;
                        return bt.compareTo(at);
                    })
                    .toList();
        } else {
            return List.of();
        }

        // Collapse sibling rows created by one multi-month payment into one receipt.
        Map<String, List<RentPayment>> grouped = new java.util.LinkedHashMap<>();
        for (RentPayment p : raw) {
            String key = (p.getPaymentGroupRef() != null && !p.getPaymentGroupRef().isBlank())
                    ? p.getPaymentGroupRef()
                    : p.getTransactionRef();
            grouped.computeIfAbsent(key, k -> new java.util.ArrayList<>()).add(p);
        }

        return grouped.entrySet().stream()
                .limit(50)
                .map(entry -> {
                    String groupRef = entry.getKey();
                    List<RentPayment> rows = entry.getValue();
                    if (rows.size() == 1) {
                        return RentDtos.PaymentSummary.from(rows.get(0));
                    }
                    RentPayment primary = rows.stream()
                            .filter(r -> groupRef.equals(r.getTransactionRef()))
                            .findFirst()
                            .orElse(rows.get(0));
                    long totalAmount = rows.stream().mapToLong(RentPayment::getAmount).sum();
                    String periods = rows.stream()
                            .map(r -> {
                                try {
                                    return r.getCharge() != null ? r.getCharge().getPeriodLabel() : null;
                                } catch (Exception ignored) {
                                    return null;
                                }
                            })
                            .filter(s -> s != null && !s.isBlank())
                            .distinct()
                            .sorted()
                            .collect(java.util.stream.Collectors.joining(", "));
                    return new RentDtos.PaymentSummary(
                            primary.getId(),
                            groupRef,
                            totalAmount,
                            primary.getCurrency(),
                            primary.getPaymentMethod().name(),
                            primary.getStatus().name(),
                            primary.getPaidAt(),
                            primary.getFailedAt(),
                            primary.getFailureReason(),
                            primary.getCreatedAt(),
                            periods.isEmpty() ? null : periods);
                })
                .toList();
    }

    /** Returns the first whitespace-delimited word of a name string. */
    private static String firstWord(String name) {
        if (name == null || name.isBlank()) return null;
        int space = name.indexOf(' ');
        return space > 0 ? name.substring(0, space) : name;
    }

}
