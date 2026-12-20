package com.scanny.service;

import com.scanny.accounting.AccountingEvent;
import com.scanny.accounting.AccountingEventPublisher;
import com.scanny.dto.RentDtos;
import com.scanny.entity.RentCharge;
import com.scanny.entity.RentDepositLedgerEntry;
import com.scanny.entity.RentLease;
import com.scanny.entity.RentPayment;
import com.scanny.entity.RentProperty;
import com.scanny.entity.RentTenant;
import com.scanny.entity.RentUnit;
import com.scanny.exception.ApiException;
import com.scanny.model.enums.RentChargeStatus;
import com.scanny.model.enums.RentLeaseStatus;
import com.scanny.model.enums.RentPaymentMethod;
import com.scanny.model.enums.RentPaymentStatus;
import com.scanny.repository.RentChargeRepository;
import com.scanny.repository.RentDepositLedgerRepository;
import com.scanny.repository.RentLeaseRepository;
import com.scanny.repository.RentPaymentRepository;
import com.scanny.repository.RentTenantRepository;
import com.scanny.repository.RentUnitRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Manages the full lifecycle of {@link RentLease} records and the rent charges
 * they generate.
 *
 * <h3>Lifecycle</h3>
 * <ol>
 *   <li>{@link #createLease} — called from {@code RentPropertyService.addTenant};
 *       creates a PENDING lease (or immediately ACTIVE if today ≥ activationDate).</li>
 *   <li>{@link #generateLeaseCharges} — generates one {@link RentCharge} per cycle
 *       up to today.  Idempotent (skips existing charges).</li>
 *   <li>{@link #runDailyLeaseJobs} — daily scheduler at 06:30 Africa/Kampala;
 *       activates PENDING leases and expires ACTIVE ones.</li>
 * </ol>
 *
 * <h3>Date math</h3>
 * All cycle-boundary arithmetic is delegated to
 * {@link RentLease#clampedDatePlusMonths} so short-month clamping (e.g.
 * activated on the 31st → Feb due date clamps to 28th/29th) is applied
 * consistently everywhere.
 */
@Service
public class LeaseService {

    private static final Logger log = LoggerFactory.getLogger(LeaseService.class);
    private static final ZoneId KAMPALA = ZoneId.of("Africa/Kampala");

    private final RentLeaseRepository leaseRepository;
    private final RentChargeRepository chargeRepository;
    private final RentPaymentRepository paymentRepository;
    private final RentUnitRepository unitRepository;
    private final RentTenantRepository tenantRepository;
    private final RentDepositLedgerRepository depositLedgerRepository;
    private final AuditService auditService;
    private final LeaseReminderService leaseReminderService;
    private final AccountingEventPublisher accountingEventPublisher;

    public LeaseService(
            RentLeaseRepository leaseRepository,
            RentChargeRepository chargeRepository,
            RentPaymentRepository paymentRepository,
            RentUnitRepository unitRepository,
            RentTenantRepository tenantRepository,
            RentDepositLedgerRepository depositLedgerRepository,
            AuditService auditService,
            LeaseReminderService leaseReminderService,
            AccountingEventPublisher accountingEventPublisher) {
        this.leaseRepository = leaseRepository;
        this.chargeRepository = chargeRepository;
        this.paymentRepository = paymentRepository;
        this.unitRepository = unitRepository;
        this.tenantRepository = tenantRepository;
        this.depositLedgerRepository = depositLedgerRepository;
        this.auditService = auditService;
        this.leaseReminderService = leaseReminderService;
        this.accountingEventPublisher = accountingEventPublisher;
    }

    // ── Create lease ──────────────────────────────────────────────────────────

    /**
     * Creates a {@link RentLease} for the given tenant/unit pair.
     *
     * <p>Also:
     * <ul>
     *   <li>Syncs {@code unit.dueDayOfMonth} to the activation day (1–28).</li>
     *   <li>Generates started cycles (and any prepaid cycles) as charges.</li>
     *   <li>Marks the first {@code prepaidMonths} cycles PAID with a CASH payment.</li>
     * </ul>
     */
    @Transactional
    public RentLease createLease(
            RentTenant tenant,
            RentUnit unit,
            RentProperty property,
            LocalDate activationDate,
            int termMonths,
            int prepaidMonths,
            boolean securityDepositReceived,
            String createdBy) {

        if (termMonths < 1) {
            throw new ApiException(400, "Lease term must be at least 1 month");
        }
        if (prepaidMonths < 0) {
            throw new ApiException(400, "Prepaid months cannot be negative");
        }
        if (prepaidMonths > termMonths) {
            throw new ApiException(400, "Prepaid months cannot exceed the lease term");
        }

        // Align unit due-day with the lease anniversary so scheduler / legacy
        // paths stay consistent with lease cycle math.
        int dueDay = Math.min(28, Math.max(1, activationDate.getDayOfMonth()));
        if (unit.getDueDayOfMonth() != dueDay) {
            unit.setDueDayOfMonth(dueDay);
            unitRepository.save(unit);
        }

        LocalDate leaseEnd = RentLease.clampedDatePlusMonths(activationDate, termMonths);

        RentLease lease = new RentLease();
        lease.setId(generateLeaseId());
        lease.setTenant(tenant);
        lease.setUnit(unit);
        lease.setMonthlyAmountSnapshot(unit.getMonthlyAmount());
        lease.setCurrency(property.getCurrency());
        lease.setActivationDate(activationDate);
        lease.setTermMonths(termMonths);
        lease.setLeaseEnd(leaseEnd);
        lease.setSecurityDepositReceived(securityDepositReceived);
        // Deposit is accounted separately from rent prepaid (typically 1× monthly rent).
        long depositAmount = securityDepositReceived ? Math.max(0, unit.getMonthlyAmount()) : 0L;
        lease.setDepositAmountSnapshot(depositAmount);
        lease.setPrepaidMonths(prepaidMonths);
        lease.setCreatedAt(Instant.now());
        lease.setCreatedBy(createdBy);

        // Assigning a tenant makes the lease ACTIVE straight away — there is no waiting state.
        LocalDate today = LocalDate.now(KAMPALA);
        lease.setStatus(RentLeaseStatus.ACTIVE);

        lease = leaseRepository.save(lease);

        // Always create prepaid cycles (even if lease is still PENDING / future).
        // Also create any started cycles up to today when ACTIVE.
        LocalDate generateThrough = today.isBefore(activationDate) ? activationDate : today;
        List<RentCharge> created = generateLeaseCharges(lease, generateThrough, prepaidMonths, createdBy);
        if (prepaidMonths > 0) {
            markPrepaidPaid(lease, property, created, prepaidMonths, createdBy);
        }

        if (depositAmount > 0) {
            recordSecurityDepositReceived(lease, property, depositAmount, createdBy);
        }

        log.info("[Lease] Created lease {} for tenant {} in unit {} — status={} activation={} end={} prepaid={} deposit={} depositAmount={}",
                lease.getId(), tenant.getId(), unit.getId(),
                lease.getStatus(), activationDate, leaseEnd, prepaidMonths, securityDepositReceived, depositAmount);
        return lease;
    }

    /** Posts a RECEIVED ledger row so refunds/deductions have a real balance to draw from,
     *  snapshotting management fee and Koddly platform cut under the same collection rule. */
    private void recordSecurityDepositReceived(
            RentLease lease, RentProperty property, long amount, String createdBy) {
        long mgmtFee = property != null ? property.computeManagementFee(amount) : 0L;
        long platCut = property != null ? property.computePlatformCut(mgmtFee) : 0L;

        RentDepositLedgerEntry entry = new RentDepositLedgerEntry();
        entry.setId(UUID.randomUUID().toString());
        entry.setLeaseId(lease.getId());
        entry.setPropertyId(property.getId());
        entry.setUnitId(lease.getUnit().getId());
        entry.setTenantId(lease.getTenant().getId());
        entry.setEntryType("RECEIVED");
        entry.setAmount(amount);
        entry.setManagementFeeAmount(mgmtFee);
        entry.setPlatformCutAmount(platCut);
        entry.setNote("1 month of rent held as security deposit at assignment");
        entry.setCreatedAt(Instant.now());
        entry.setCreatedBy(createdBy != null ? createdBy : "system");
        depositLedgerRepository.save(entry);

        publishDepositCollectionAccountingEvent(entry, property);
    }

    private void publishDepositCollectionAccountingEvent(RentDepositLedgerEntry entry, RentProperty property) {
        if (accountingEventPublisher == null) return;
        try {
            long gross = entry.getAmount();
            long platformFee = entry.getPlatformCutAmount();
            long net = Math.max(0L, gross - platformFee);
            String propId = property != null ? property.getId() : entry.getPropertyId();
            accountingEventPublisher.publish(new AccountingEvent(
                    "RENT_DEPOSIT:" + entry.getId(),
                    "RENT_PAYMENT_RECEIVED",
                    "RENT",
                    "DEP-" + entry.getId(),
                    gross, platformFee, net,
                    0L, 0L, 0L,
                    null, propId, entry.getTenantId(), null,
                    "CASH",
                    "Security deposit received — " + entry.getId(),
                    null
            ));
        } catch (Exception ex) {
            log.error("[Accounting] Failed to publish deposit collection event {}: {}",
                    entry.getId(), ex.getMessage(), ex);
        }
    }

    /** Backward-compatible overload used by tests / callers without prepaid. */
    @Transactional
    public RentLease createLease(
            RentTenant tenant,
            RentUnit unit,
            RentProperty property,
            LocalDate activationDate,
            int termMonths,
            String createdBy) {
        return createLease(tenant, unit, property, activationDate, termMonths, 0, false, createdBy);
    }

    // ── Generate charges for a lease ─────────────────────────────────────────

    /**
     * Generates charges for cycles that have started by {@code upToDate}, plus
     * any additional prepaid cycles (1..prepaidMonths) even if they start later.
     */
    @Transactional
    public List<RentCharge> generateLeaseCharges(RentLease lease, LocalDate upToDate, String createdBy) {
        return generateLeaseCharges(lease, upToDate, lease.getPrepaidMonths(), createdBy);
    }

    @Transactional
    public List<RentCharge> generateLeaseCharges(
            RentLease lease, LocalDate upToDate, int prepaidMonths, String createdBy) {
        List<RentCharge> created = new ArrayList<>();

        for (int n = 1; n <= lease.getTermMonths(); n++) {
            LocalDate cycleStart = lease.cycleStart(n);
            boolean prepaidCycle = n <= prepaidMonths;
            // Started cycles always; prepaid cycles even if their start is still ahead.
            if (!prepaidCycle && cycleStart.isAfter(upToDate)) break;

            LocalDate dueDate = lease.cycleDueDate(n);
            // Period label = calendar month the rent covers (cycle start), not due date.
            // Due date is usually next month and was hiding prepaid cash from the current book.
            String periodLabel = toPeriodLabel(cycleStart);

            boolean exists = chargeRepository.existsByTenant_IdAndPeriodLabel(
                    lease.getTenant().getId(), periodLabel);
            if (exists) continue;

            RentCharge charge = new RentCharge();
            charge.setLease(lease);
            charge.setTenant(lease.getTenant());
            charge.setUnit(lease.getUnit());
            charge.setAmount(lease.getMonthlyAmountSnapshot());
            charge.setCurrency(lease.getCurrency());
            charge.setPeriodLabel(periodLabel);
            charge.setPeriodStart(cycleStart);
            charge.setDueDate(dueDate);
            charge.setStatus(RentChargeStatus.UNPAID);
            charge.setCreatedAt(Instant.now());
            charge.setCreatedBy(createdBy);
            if (prepaidCycle) {
                charge.setNotes("Prepaid at assignment");
            }

            created.add(chargeRepository.save(charge));
        }

        if (!created.isEmpty()) {
            log.debug("[Lease] Generated {} charge(s) for lease {}", created.size(), lease.getId());
        }
        return created;
    }

    /**
     * Marks cycles 1..prepaidMonths as PAID and records a matching CASH payment,
     * snapshotting the property's management fee and Koddly platform cut and
     * publishing the accounting event just like any other rent collection.
     */
    private void markPrepaidPaid(
            RentLease lease, RentProperty property, List<RentCharge> newlyCreated, int prepaidMonths, String createdBy) {
        int marked = 0;
        for (int n = 1; n <= prepaidMonths; n++) {
            String periodLabel = toPeriodLabel(lease.cycleStart(n));
            RentCharge charge = chargeRepository
                    .findByTenant_IdAndPeriodLabel(lease.getTenant().getId(), periodLabel)
                    .orElse(null);
            if (charge == null) continue;
            if (charge.getStatus() == RentChargeStatus.PAID
                    || charge.getStatus() == RentChargeStatus.WAIVED) {
                continue;
            }

            long amount = charge.getAmount();
            long mgmtFee = property != null ? property.computeManagementFee(amount) : 0L;
            long platCut = property != null ? property.computePlatformCut(mgmtFee) : 0L;

            RentPayment payment = new RentPayment();
            payment.setCharge(charge);
            payment.setTransactionRef("PREPAY-" + lease.getId() + "-M" + n);
            payment.setAmount(amount);
            payment.setPlatformFeeAmount(0L);
            payment.setManagementFeeAmount(mgmtFee);
            payment.setPlatformCutAmount(platCut);
            payment.setCurrency(charge.getCurrency());
            payment.setPaymentMethod(RentPaymentMethod.CASH);
            payment.setStatus(RentPaymentStatus.Completed);
            payment.setPaidAt(Instant.now());
            payment.setRecordedBy(createdBy);
            payment.setCreatedBy(createdBy);
            paymentRepository.save(payment);

            charge.getPayments().add(payment);
            charge.setStatus(RentChargeStatus.PAID);
            charge.setUpdatedAt(Instant.now());
            if (charge.getNotes() == null || charge.getNotes().isBlank()) {
                charge.setNotes("Prepaid at assignment");
            }
            chargeRepository.save(charge);

            publishPrepaidAccountingEvent(payment, charge, property);
            marked++;
        }
        log.info("[Lease] Marked {} prepaid cycle(s) PAID for lease {} (created={})",
                marked, lease.getId(), newlyCreated != null ? newlyCreated.size() : 0);
    }

    private void publishPrepaidAccountingEvent(RentPayment payment, RentCharge charge, RentProperty property) {
        if (accountingEventPublisher == null) return;
        try {
            long gross = payment.getTotalCharged();
            long platformFee = payment.getPlatformFeeAmount() + payment.getPlatformCutAmount();
            long net = Math.max(0L, gross - platformFee);
            String propId = property != null ? property.getId() : null;
            String tenantId = charge.getTenant() != null ? charge.getTenant().getId() : null;
            accountingEventPublisher.publish(new AccountingEvent(
                    "RENT_PAYMENT:" + payment.getTransactionRef(),
                    "RENT_PAYMENT_RECEIVED",
                    "RENT",
                    payment.getTransactionRef(),
                    gross, platformFee, net,
                    0L, 0L, 0L,
                    null, propId, tenantId, null,
                    payment.getPaymentMethod() != null ? payment.getPaymentMethod().name() : "CASH",
                    "Initial rent payment — " + payment.getTransactionRef(),
                    null
            ));
        } catch (Exception ex) {
            log.error("[Accounting] Failed to publish prepaid rent payment event {}: {}",
                    payment.getTransactionRef(), ex.getMessage(), ex);
        }
    }

    // ── Activate / expire leases ──────────────────────────────────────────────

    /**
     * Daily scheduler at 06:30 Africa/Kampala.
     * <ol>
     *   <li>Activates PENDING leases whose activationDate has arrived.</li>
     *   <li>Expires ACTIVE leases whose leaseEnd date has passed.</li>
     *   <li>For each newly active lease, generates any outstanding charges.</li>
     *   <li>For every ACTIVE lease, generates the current cycle if missing.</li>
     * </ol>
     */
    @Scheduled(cron = "${scanny.rent.lease-job-cron:0 30 6 * * *}", zone = "Africa/Kampala")
    @Transactional
    public void runDailyLeaseJobs() {
        LocalDate today = LocalDate.now(KAMPALA);
        log.info("[Lease] Running daily lease jobs for {}", today);

        int activated = 0;
        int expired   = 0;
        int toppedUp  = 0;

        // Activate PENDING leases
        for (RentLease lease : leaseRepository.findPendingDueForActivation(today)) {
            lease.setStatus(RentLeaseStatus.ACTIVE);
            lease.setUpdatedAt(Instant.now());
            leaseRepository.save(lease);
            generateLeaseCharges(lease, today, "scheduler");
            activated++;
        }

        // Expire ACTIVE leases whose end date has passed
        for (RentLease lease : leaseRepository.findExpiredActive(today)) {
            lease.setStatus(RentLeaseStatus.EXPIRED);
            lease.setUpdatedAt(Instant.now());
            leaseRepository.save(lease);
            expired++;
        }

        // Auto-create the current cycle charge for every ACTIVE lease (no manual Generate)
        for (RentLease lease : leaseRepository.findByStatus(RentLeaseStatus.ACTIVE)) {
            if (lease.getLeaseEnd().isBefore(today)) continue;
            List<RentCharge> created = generateLeaseCharges(lease, today, "scheduler");
            if (!created.isEmpty()) toppedUp += created.size();
        }

        log.info("[Lease] Daily lease jobs done — activated={}, expired={}, chargesCreated={}",
                activated, expired, toppedUp);
    }

    // ── Lease lifecycle (renew / notice / terminate) ──────────────────────────
    // Authorization (manager access to the property) is enforced by the caller.

    /**
     * Renews a lease for the same tenant and unit.
     *
     * <p>The old lease is marked EXPIRED (after billing any cycles that were not
     * generated yet, so there is no rent gap) and a new ACTIVE lease is created
     * starting on the old lease's end date, anchored to the same cycle chain.
     * The new lease snapshots the unit's current monthly rent.
     */
    @Transactional
    public RentDtos.LeaseResponse renewLease(
            String propertyId, String leaseId, int termMonths, String actor) {
        if (termMonths < 1) {
            throw new ApiException(400, "Lease term must be at least 1 month");
        }
        RentLease old = requireLeaseForProperty(propertyId, leaseId);
        if (old.getStatus() != RentLeaseStatus.ACTIVE && old.getStatus() != RentLeaseStatus.EXPIRED) {
            throw new ApiException(409, "Only ACTIVE or EXPIRED leases can be renewed (status is "
                    + old.getStatus() + ")");
        }
        RentTenant tenant = old.getTenant();
        if (!tenant.isActive()) {
            throw new ApiException(409, "Tenant is no longer active — assign a new tenant instead");
        }
        RentUnit unit = old.getUnit();
        leaseRepository.findByUnit_IdAndStatus(unit.getId(), RentLeaseStatus.ACTIVE)
                .filter(l -> !l.getId().equals(old.getId()))
                .ifPresent(l -> {
                    throw new ApiException(409, "This unit already has an active lease");
                });

        LocalDate today = LocalDate.now(KAMPALA);
        LocalDate start = old.getLeaseEnd();

        // Bill every remaining cycle of the old lease before it is closed.
        generateLeaseCharges(old, old.getLeaseEnd(), actor);
        old.setStatus(RentLeaseStatus.EXPIRED);
        old.setUpdatedAt(Instant.now());
        leaseRepository.saveAndFlush(old); // free the one-active-lease-per-unit slot first

        int dueDay = Math.min(28, Math.max(1, start.getDayOfMonth()));
        if (unit.getDueDayOfMonth() != dueDay) {
            unit.setDueDayOfMonth(dueDay);
            unitRepository.save(unit);
        }

        RentLease next = new RentLease();
        next.setId(generateLeaseId());
        next.setTenant(tenant);
        next.setUnit(unit);
        next.setMonthlyAmountSnapshot(unit.getMonthlyAmount() > 0
                ? unit.getMonthlyAmount() : old.getMonthlyAmountSnapshot());
        next.setCurrency(old.getCurrency());
        next.setActivationDate(start);
        next.setTermMonths(termMonths);
        next.setLeaseEnd(RentLease.clampedDatePlusMonths(start, termMonths));
        next.setStatus(RentLeaseStatus.ACTIVE);
        next.setSecurityDepositReceived(old.isSecurityDepositReceived());
        // Carry the recorded deposit figure; do not post another RECEIVED (already on unit ledger).
        next.setDepositAmountSnapshot(old.getDepositAmountSnapshot() > 0
                ? old.getDepositAmountSnapshot()
                : (old.isSecurityDepositReceived() ? next.getMonthlyAmountSnapshot() : 0L));
        next.setRenewedFromLeaseId(old.getId());
        next.setCreatedAt(Instant.now());
        next.setCreatedBy(actor);
        next = leaseRepository.save(next);

        // Catch-up charges when the renewal is recorded after the new term has started.
        generateLeaseCharges(next, today, 0, actor);

        tenant.setLeaseEnd(next.getLeaseEnd());
        tenantRepository.save(tenant);

        log.info("[Lease] Renewed lease {} → {} for tenant {} ({} months)",
                old.getId(), next.getId(), tenant.getId(), termMonths);
        auditService.success("RENT_LEASE_RENEWED", "rent_lease", next.getId(),
                Map.of("renewedFrom", old.getId(), "propertyId", propertyId,
                       "termMonths", termMonths, "by", actor));
        return toResponse(next);
    }

    /** How many unpaid months past the lease end still count as a holdover that paying can renew. */
    public static final int MAX_HOLDOVER_MONTHS = 3;

    /**
     * The lease that rent payments attach to: the tenant's ACTIVE lease, or — when it has
     * run out but the tenant is still in the unit — the most recently expired one.
     */
    @Transactional(readOnly = true)
    public Optional<RentLease> findRenewableLeaseForTenant(String tenantId) {
        List<RentLease> leases = leaseRepository.findByTenant_IdOrderByActivationDateDesc(tenantId);
        return leases.stream().filter(l -> l.getStatus() == RentLeaseStatus.ACTIVE).findFirst()
                .or(() -> leases.stream().filter(l -> l.getStatus() == RentLeaseStatus.EXPIRED).findFirst());
    }

    /**
     * 1-based number of the lease cycle containing {@code today}, <em>not</em> capped at the
     * term — a lease that has run out keeps counting so holdover months can be billed.
     */
    public static int cycleNumberOn(RentLease lease, LocalDate today) {
        if (today.isBefore(lease.getActivationDate())) return 1;
        int n = RentLease.monthsBetween(lease.getActivationDate(), today) + 1;
        while (lease.cycleStart(n + 1).compareTo(today) <= 0) n++;
        while (n > 1 && lease.cycleStart(n).isAfter(today)) n--;
        return n;
    }

    /**
     * Automatic renewal: once the tenant has paid, in full, the months that follow the lease
     * end, the lease is extended to cover them — no manager action needed. The renewal is as
     * long as the run of fully-paid months (pay one month, renew one month). An expired lease
     * is reactivated. Skipped when a notice to vacate is on file: the manager decides then.
     *
     * @return true if the lease was extended
     */
    @Transactional
    public boolean autoRenewForPaidCycles(String leaseId) {
        RentLease lease = leaseRepository.findByIdWithDetails(leaseId).orElse(null);
        if (lease == null) return false;
        if (lease.getStatus() != RentLeaseStatus.ACTIVE && lease.getStatus() != RentLeaseStatus.EXPIRED) {
            return false;
        }
        RentTenant tenant = lease.getTenant();
        int term = lease.getTermMonths();
        int paidThrough = term;
        for (int n = term + 1; n <= term + 36; n++) {
            RentCharge c = chargeRepository
                    .findByTenant_IdAndPeriodLabel(tenant.getId(), toPeriodLabel(lease.cycleStart(n)))
                    .orElse(null);
            if (c == null || c.getStatus() != RentChargeStatus.PAID) break;
            paidThrough = n;
        }
        if (paidThrough == term) return false;

        if (lease.getNoticeEffectiveDate() != null) {
            log.warn("[Lease] Lease {} has a notice to vacate — not auto-renewing despite paid months", leaseId);
            return false;
        }
        if (!tenant.isActive()) return false;
        if (lease.getStatus() == RentLeaseStatus.EXPIRED) {
            boolean otherActive = leaseRepository.findByUnit_IdAndStatus(
                    lease.getUnit().getId(), RentLeaseStatus.ACTIVE)
                    .filter(l -> !l.getId().equals(lease.getId())).isPresent();
            if (otherActive) return false;
            lease.setStatus(RentLeaseStatus.ACTIVE);
        }

        LocalDate oldEnd = lease.getLeaseEnd();
        RentUnit unit = lease.getUnit();
        if (unit.getMonthlyAmount() > 0) lease.setMonthlyAmountSnapshot(unit.getMonthlyAmount());
        lease.setTermMonths(paidThrough);
        lease.setLeaseEnd(RentLease.clampedDatePlusMonths(lease.getActivationDate(), paidThrough));
        lease.setUpdatedAt(Instant.now());
        leaseRepository.save(lease);

        tenant.setLeaseEnd(lease.getLeaseEnd());
        tenantRepository.save(tenant);

        int added = paidThrough - term;
        log.info("[Lease] Auto-renewed lease {} by {} month(s): {} → {}",
                leaseId, added, oldEnd, lease.getLeaseEnd());
        auditService.success("RENT_LEASE_AUTO_RENEWED", "rent_lease", leaseId,
                Map.of("propertyId", unit.getProperty().getId(),
                       "monthsAdded", added,
                       "previousEnd", String.valueOf(oldEnd),
                       "newEnd", String.valueOf(lease.getLeaseEnd()),
                       "by", "tenant-payment"));
        leaseReminderService.queueAutoRenewed(lease, added);
        return true;
    }

    /** Records that notice to vacate was given; the lease stays ACTIVE until terminated. */
    @Transactional
    public RentDtos.LeaseResponse giveNotice(
            String propertyId, String leaseId, String effectiveDate, String reason, String actor) {
        RentLease lease = requireLeaseForProperty(propertyId, leaseId);
        // An EXPIRED lease whose tenant is still in the unit renews itself when they pay, so
        // the manager must be able to stop that by giving notice here as well.
        if (lease.getStatus() != RentLeaseStatus.ACTIVE && lease.getStatus() != RentLeaseStatus.EXPIRED) {
            throw new ApiException(409, "Notice can only be given on an ACTIVE or EXPIRED lease (status is "
                    + lease.getStatus() + ")");
        }
        LocalDate effective;
        try {
            effective = LocalDate.parse(effectiveDate == null ? "" : effectiveDate.trim());
        } catch (java.time.format.DateTimeParseException e) {
            throw new ApiException(400, "Invalid effectiveDate (expected YYYY-MM-DD): " + effectiveDate);
        }
        if (effective.isBefore(LocalDate.now(KAMPALA))) {
            throw new ApiException(400, "effectiveDate cannot be in the past");
        }
        String noticeReason = reason == null ? "" : reason.trim();
        if (noticeReason.isBlank()) {
            throw new ApiException(400, "A reason is required when giving notice to vacate");
        }
        if (noticeReason.length() > 1000) {
            throw new ApiException(400, "Reason must be at most 1000 characters");
        }
        lease.setNoticeGivenAt(Instant.now());
        lease.setNoticeEffectiveDate(effective);
        lease.setNoticeReason(noticeReason);
        lease.setUpdatedAt(Instant.now());
        leaseRepository.save(lease);

        // The tenant must be told: queue the SMS / WhatsApp message (channels are configurable).
        // The notice is also returned in the tenant's own pay context, so they see it in-app.
        leaseReminderService.queueNoticeGiven(lease);

        auditService.success("RENT_LEASE_NOTICE_GIVEN", "rent_lease", leaseId,
                Map.of("propertyId", propertyId, "effectiveDate", effective.toString(), "by", actor));
        return toResponse(lease);
    }

    /**
     * Terminates a lease: status → TERMINATED, the tenant is deactivated (which frees
     * the unit) and unpaid cycles that have not started yet are waived.
     */
    @Transactional
    public RentDtos.LeaseResponse terminateLease(
            String propertyId, String leaseId, String reason, String actor) {
        RentLease lease = requireLeaseForProperty(propertyId, leaseId);
        if (lease.getStatus() == RentLeaseStatus.TERMINATED) {
            throw new ApiException(409, "Lease is already terminated");
        }
        LocalDate today = LocalDate.now(KAMPALA);

        lease.setStatus(RentLeaseStatus.TERMINATED);
        lease.setUpdatedAt(Instant.now());
        leaseRepository.save(lease);

        RentTenant tenant = lease.getTenant();
        tenant.setActive(false);
        tenantRepository.save(tenant);

        int waived = 0;
        for (RentCharge c : chargeRepository.findByLease_IdOrderByDueDateAsc(leaseId)) {
            boolean notStarted = c.getPeriodStart() != null && c.getPeriodStart().isAfter(today);
            if (notStarted && c.getStatus() == RentChargeStatus.UNPAID && c.getPaidAmount() == 0) {
                c.setStatus(RentChargeStatus.WAIVED);
                c.setNotes("Waived: lease terminated");
                c.setUpdatedAt(Instant.now());
                chargeRepository.save(c);
                waived++;
            }
        }

        log.info("[Lease] Terminated lease {} (tenant {}, waivedFutureCharges={})",
                leaseId, tenant.getId(), waived);
        auditService.success("RENT_LEASE_TERMINATED", "rent_lease", leaseId,
                Map.of("propertyId", propertyId, "tenantId", tenant.getId(),
                       "reason", reason != null ? reason.trim() : "", "by", actor));
        leaseReminderService.queueTerminated(lease);
        return toResponse(lease);
    }

    private RentLease requireLeaseForProperty(String propertyId, String leaseId) {
        RentLease lease = leaseRepository.findByIdWithDetails(leaseId)
                .orElseThrow(() -> new ApiException(404, "Lease not found"));
        if (!lease.getUnit().getProperty().getId().equals(propertyId)) {
            throw new ApiException(403, "Lease does not belong to this property");
        }
        return lease;
    }

    // ── Queries ───────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public Optional<RentLease> findActiveLease(String unitId) {
        return leaseRepository.findByUnit_IdAndStatus(unitId, RentLeaseStatus.ACTIVE);
    }

    @Transactional(readOnly = true)
    public Optional<RentLease> findActiveLeaseForTenant(String tenantId) {
        return leaseRepository.findByTenant_IdOrderByActivationDateDesc(tenantId)
                .stream()
                .filter(l -> l.getStatus() == RentLeaseStatus.ACTIVE)
                .findFirst();
    }

    /**
     * Every rent cycle for the tenant calendar, each with its status (PAID, WAIVED, UNPAID,
     * PARTIAL, OVERDUE …) so the calendar can colour paid days green, unpaid-and-due days red and
     * awaiting-payment days orange. Utility / other charges don't cover rent days and are skipped.
     */
    @Transactional(readOnly = true)
    public List<RentDtos.CoveredPeriod> coveredPeriodsForTenant(String tenantId) {
        return chargeRepository.findByTenant_IdOrderByDueDateDesc(tenantId).stream()
                .filter(c -> "RENT".equals(c.getChargeType()))
                .map(c -> {
                    LocalDate end = c.getDueDate();
                    LocalDate start = c.getPeriodStart() != null
                            ? c.getPeriodStart()
                            : end.minusMonths(1);
                    // Day the money actually arrived (latest completed payment) — lets the
                    // calendar show overdue days in red up to the payment day, where the
                    // green box starts. Null for waived charges.
                    LocalDate paidOn = c.getPayments().stream()
                            .filter(p -> p.getStatus() == RentPaymentStatus.Completed && p.getPaidAt() != null)
                            .map(RentPayment::getPaidAt)
                            .max(Instant::compareTo)
                            .map(i -> i.atZone(KAMPALA).toLocalDate())
                            .orElse(null);
                    long amountPaid = c.getPayments().stream()
                            .filter(p -> p.getStatus() == RentPaymentStatus.Completed)
                            .mapToLong(RentPayment::getAmount)
                            .sum();
                    return new RentDtos.CoveredPeriod(start, end, paidOn, c.getStatus().name(),
                            amountPaid, c.getPeriodLabel());
                })
                .toList();
    }

    // ── DTOs ──────────────────────────────────────────────────────────────────

    public RentDtos.LeaseResponse toResponse(RentLease lease) {
        LocalDate today = LocalDate.now(KAMPALA);
        int monthNo = lease.currentMonthNumber(today);
        long daysLeft = lease.getStatus() == RentLeaseStatus.ACTIVE
                ? today.until(lease.getLeaseEnd(), java.time.temporal.ChronoUnit.DAYS)
                : 0;
        return new RentDtos.LeaseResponse(
                lease.getId(),
                lease.getTenant().getId(),
                lease.getUnit().getId(),
                lease.getMonthlyAmountSnapshot(),
                lease.getCurrency(),
                lease.getActivationDate(),
                lease.getTermMonths(),
                lease.getLeaseEnd(),
                lease.getStatus().name(),
                monthNo,
                daysLeft,
                lease.getNoticeGivenAt(),
                lease.getNoticeEffectiveDate(),
                lease.getNoticeReason(),
                lease.getRenewedFromLeaseId());
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    static String toPeriodLabel(LocalDate dueDate) {
        return String.format("%04d-%02d", dueDate.getYear(), dueDate.getMonthValue());
    }

    private static String generateLeaseId() {
        return "RL-" + UUID.randomUUID().toString().replace("-", "").substring(0, 10).toUpperCase();
    }
}
