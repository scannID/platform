package com.scanny.service;

import com.scanny.accounting.AccountingEvent;
import com.scanny.accounting.AccountingEventPublisher;
import com.scanny.dto.RentDtos;
import com.scanny.entity.RentAccount;
import com.scanny.entity.RentChecklist;
import com.scanny.entity.RentChecklistItem;
import com.scanny.entity.RentCharge;
import com.scanny.entity.RentDepositLedgerEntry;
import com.scanny.entity.RentLease;
import com.scanny.entity.RentProperty;
import com.scanny.entity.RentTenant;
import com.scanny.entity.RentUnit;
import com.scanny.entity.RentViewingLead;
import com.scanny.exception.ApiException;
import com.scanny.model.enums.RentChargeStatus;
import com.scanny.model.enums.RentLeaseStatus;
import com.scanny.repository.RentChargeRepository;
import com.scanny.repository.RentChecklistItemRepository;
import com.scanny.repository.RentChecklistRepository;
import com.scanny.repository.RentDepositLedgerRepository;
import com.scanny.repository.RentLeaseRepository;
import com.scanny.repository.RentTenantRepository;
import com.scanny.repository.RentUnitRepository;
import com.scanny.repository.RentViewingLeadRepository;
import com.scanny.util.PhoneNormalizer;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Property-manager operations beyond rent collection itself: deposit ledger,
 * vacancy pipeline (viewing leads), ad-hoc charges and move-in / move-out checklists.
 * Authorization is checked here through {@link RentPropertyService}.
 */
@Service
public class RentOpsService {

    private static final ZoneId KAMPALA = ZoneId.of("Africa/Kampala");

    private static final Set<String> DEPOSIT_ENTRY_TYPES = Set.of("RECEIVED", "DEDUCTION", "REFUND");
    private static final Set<String> LEAD_STATUSES = Set.of(
            "INTERESTED", "SCHEDULED", "APPLIED", "ACCEPTED", "REJECTED", "PAID_VIEW");
    private static final Set<String> ADHOC_CHARGE_TYPES = Set.of("UTILITY", "OTHER", "DEPOSIT");

    private static final List<String> MOVE_IN_ITEMS = List.of(
            "Keys handed over", "Meter reading recorded", "Deposit received",
            "Unit inspected", "Welcome pack");
    private static final List<String> MOVE_OUT_ITEMS = List.of(
            "Keys returned", "Meter reading final", "Damages noted",
            "Deposit refunded/settled", "Unit cleaned");

    private final RentPropertyService propertyService;
    private final RentUnitRepository unitRepository;
    private final RentTenantRepository tenantRepository;
    private final RentLeaseRepository leaseRepository;
    private final RentChargeRepository chargeRepository;
    private final RentDepositLedgerRepository depositLedgerRepository;
    private final RentViewingLeadRepository viewingLeadRepository;
    private final RentChecklistRepository checklistRepository;
    private final RentChecklistItemRepository checklistItemRepository;
    private final AuditService auditService;
    private final TransactionTemplate transactionTemplate;
    private final AccountingEventPublisher accountingEventPublisher;

    public RentOpsService(
            RentPropertyService propertyService,
            RentUnitRepository unitRepository,
            RentTenantRepository tenantRepository,
            RentLeaseRepository leaseRepository,
            RentChargeRepository chargeRepository,
            RentDepositLedgerRepository depositLedgerRepository,
            RentViewingLeadRepository viewingLeadRepository,
            RentChecklistRepository checklistRepository,
            RentChecklistItemRepository checklistItemRepository,
            AuditService auditService,
            PlatformTransactionManager transactionManager,
            AccountingEventPublisher accountingEventPublisher) {
        this.propertyService = propertyService;
        this.unitRepository = unitRepository;
        this.tenantRepository = tenantRepository;
        this.leaseRepository = leaseRepository;
        this.chargeRepository = chargeRepository;
        this.depositLedgerRepository = depositLedgerRepository;
        this.viewingLeadRepository = viewingLeadRepository;
        this.checklistRepository = checklistRepository;
        this.checklistItemRepository = checklistItemRepository;
        this.auditService = auditService;
        this.transactionTemplate = new TransactionTemplate(transactionManager);
        this.accountingEventPublisher = accountingEventPublisher;
    }

    // ── Deposit ledger ────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public RentDtos.DepositLedgerResponse getDepositLedger(
            RentAccount account, String propertyId, String unitId) {
        RentProperty property = propertyService.requireProperty(propertyId);
        propertyService.requireAnyAccess(account, property);
        requireUnit(propertyId, unitId);
        return buildLedger(propertyId, unitId);
    }

    /**
     * Appends a ledger entry. {@code RECEIVED} flags the lease's security deposit as
     * received; {@code DEDUCTION} / {@code REFUND} cannot exceed the amount held.
     */
    @Transactional
    public RentDtos.DepositLedgerResponse addDepositEntry(
            RentAccount account, String propertyId, String unitId, RentDtos.DepositLedgerRequest req) {

        RentProperty property = propertyService.requireProperty(propertyId);
        propertyService.requireManagerAccess(account, property);
        requireUnit(propertyId, unitId);

        String entryType = req.entryType() == null ? "" : req.entryType().trim().toUpperCase();
        if (!DEPOSIT_ENTRY_TYPES.contains(entryType)) {
            throw new ApiException(400, "Invalid entryType: " + req.entryType()
                    + ". Must be RECEIVED, DEDUCTION or REFUND");
        }

        RentLease lease = null;
        if (req.leaseId() != null && !req.leaseId().isBlank()) {
            lease = leaseRepository.findByIdWithDetails(req.leaseId().trim())
                    .orElseThrow(() -> new ApiException(404, "Lease not found"));
            if (!lease.getUnit().getId().equals(unitId)) {
                throw new ApiException(400, "Lease does not belong to this unit");
            }
        } else {
            lease = leaseRepository.findByUnit_IdAndStatus(unitId, RentLeaseStatus.ACTIVE).orElse(null);
        }

        if (!"RECEIVED".equals(entryType)) {
            long held = depositLedgerRepository.sumHeldByUnitId(unitId);
            if (req.amount() > held) {
                throw new ApiException(400, "Amount exceeds the deposit held (" + held + ")");
            }
        }

        String tenantId = lease != null
                ? lease.getTenant().getId()
                : tenantRepository.findByUnit_IdAndActiveTrue(unitId).map(RentTenant::getId).orElse(null);

        long mgmtFee = "RECEIVED".equals(entryType) ? property.computeManagementFee(req.amount()) : 0L;
        long platCut = "RECEIVED".equals(entryType) ? property.computePlatformCut(mgmtFee) : 0L;

        RentDepositLedgerEntry entry = new RentDepositLedgerEntry();
        entry.setId(UUID.randomUUID().toString());
        entry.setLeaseId(lease != null ? lease.getId() : null);
        entry.setPropertyId(propertyId);
        entry.setUnitId(unitId);
        entry.setTenantId(tenantId);
        entry.setEntryType(entryType);
        entry.setAmount(req.amount());
        entry.setManagementFeeAmount(mgmtFee);
        entry.setPlatformCutAmount(platCut);
        entry.setNote(req.note() != null && !req.note().isBlank() ? req.note().trim() : null);
        entry.setCreatedAt(Instant.now());
        entry.setCreatedBy(account.getEmail());
        depositLedgerRepository.save(entry);

        if ("RECEIVED".equals(entryType) && accountingEventPublisher != null) {
            try {
                long gross = entry.getAmount();
                long platformFee = entry.getPlatformCutAmount();
                long net = Math.max(0L, gross - platformFee);
                accountingEventPublisher.publish(new AccountingEvent(
                        "RENT_DEPOSIT:" + entry.getId(),
                        "RENT_PAYMENT_RECEIVED",
                        "RENT",
                        "DEP-" + entry.getId(),
                        gross, platformFee, net,
                        0L, 0L, 0L,
                        null, propertyId, tenantId, null,
                        "CASH",
                        "Security deposit received — " + entry.getId(),
                        null
                ));
            } catch (Exception ignored) {
                // Best-effort accounting event; never roll back deposit recording
            }
        }

        if ("RECEIVED".equals(entryType) && lease != null && !lease.isSecurityDepositReceived()) {
            lease.setSecurityDepositReceived(true);
            lease.setUpdatedAt(Instant.now());
            leaseRepository.save(lease);
        }

        auditService.success("RENT_DEPOSIT_LEDGER_ENTRY", "rent_deposit_ledger", entry.getId(),
                Map.of("propertyId", propertyId, "unitId", unitId, "entryType", entryType,
                       "amount", req.amount(), "by", account.getEmail()));
        return buildLedger(propertyId, unitId);
    }

    private RentDtos.DepositLedgerResponse buildLedger(String propertyId, String unitId) {
        List<RentDtos.DepositLedgerEntryResponse> entries =
                depositLedgerRepository.findByUnitIdOrderByCreatedAtDesc(unitId).stream()
                        .map(RentDtos.DepositLedgerEntryResponse::from)
                        .toList();
        long received = depositLedgerRepository.sumByUnitIdAndEntryType(unitId, "RECEIVED");
        long refunded = depositLedgerRepository.sumByUnitIdAndEntryType(unitId, "REFUND");
        long deducted = depositLedgerRepository.sumByUnitIdAndEntryType(unitId, "DEDUCTION");
        long held = depositLedgerRepository.sumHeldByUnitId(unitId);
        String status;
        if (received <= 0 && held <= 0) {
            status = "NONE";
        } else if (held <= 0 && refunded > 0) {
            status = "REFUNDED";
        } else if (held > 0 && (refunded > 0 || deducted > 0) && held < received) {
            status = "PARTIAL";
        } else if (held > 0) {
            status = "HELD";
        } else {
            status = "NONE";
        }
        // What the tenant handed over at assignment: monthly rent × months paid
        // (rent months + 1 month when a security deposit was taken).
        long monthlyRent = 0;
        int monthsPaid = 0;
        RentLease lease = leaseRepository.findByUnit_IdAndStatus(unitId, RentLeaseStatus.ACTIVE)
                .orElse(null);
        if (lease != null) {
            monthlyRent = lease.getMonthlyAmountSnapshot();
            monthsPaid = lease.getPrepaidMonths() + (lease.isSecurityDepositReceived() ? 1 : 0);
        }
        return new RentDtos.DepositLedgerResponse(
                propertyId, unitId, held, received, refunded, deducted, status, entries,
                monthlyRent, monthsPaid, monthlyRent * monthsPaid);
    }

    // ── Vacancy pipeline (viewing leads) ──────────────────────────────────────

    @Transactional(readOnly = true)
    public List<RentDtos.ViewingLeadResponse> listViewingLeads(
            RentAccount account, String propertyId, String status) {
        RentProperty property = propertyService.requireProperty(propertyId);
        propertyService.requireAnyAccess(account, property);

        String filter = status == null || status.isBlank() ? null : normalizeLeadStatus(status);
        return viewingLeadRepository.findByPropertyIdOrderByUpdatedAtDesc(propertyId).stream()
                .filter(l -> filter == null || filter.equals(l.getStatus()))
                .map(RentDtos.ViewingLeadResponse::from)
                .toList();
    }

    @Transactional
    public RentDtos.ViewingLeadResponse createViewingLead(
            RentAccount account, String propertyId, RentDtos.CreateViewingLeadRequest req) {
        RentProperty property = propertyService.requireProperty(propertyId);
        propertyService.requireManagerAccess(account, property);

        String unitId = null;
        if (req.unitId() != null && !req.unitId().isBlank()) {
            unitId = requireUnit(propertyId, req.unitId().trim()).getId();
        }

        RentViewingLead lead = new RentViewingLead();
        lead.setId(UUID.randomUUID().toString());
        lead.setPropertyId(propertyId);
        lead.setUnitId(unitId);
        lead.setPhone(PhoneNormalizer.normalize(req.phone().trim()));
        lead.setName(req.name() != null && !req.name().isBlank() ? req.name().trim() : null);
        lead.setStatus(req.status() != null && !req.status().isBlank()
                ? normalizeLeadStatus(req.status()) : "INTERESTED");
        lead.setNotes(req.notes() != null && !req.notes().isBlank() ? req.notes().trim() : null);
        lead.setCreatedAt(Instant.now());
        lead.setUpdatedAt(Instant.now());
        viewingLeadRepository.save(lead);

        auditService.success("RENT_VIEWING_LEAD_CREATED", "rent_viewing_lead", lead.getId(),
                Map.of("propertyId", propertyId, "by", account.getEmail()));
        return RentDtos.ViewingLeadResponse.from(lead);
    }

    /** Partial update — {@code null} fields are left unchanged. */
    @Transactional
    public RentDtos.ViewingLeadResponse updateViewingLead(
            RentAccount account, String propertyId, String leadId, RentDtos.UpdateViewingLeadRequest req) {
        RentProperty property = propertyService.requireProperty(propertyId);
        propertyService.requireManagerAccess(account, property);

        RentViewingLead lead = viewingLeadRepository.findById(leadId)
                .filter(l -> l.getPropertyId().equals(propertyId))
                .orElseThrow(() -> new ApiException(404, "Viewing lead not found"));

        if (req.status() != null && !req.status().isBlank()) {
            lead.setStatus(normalizeLeadStatus(req.status()));
        }
        if (req.notes() != null) {
            lead.setNotes(req.notes().isBlank() ? null : req.notes().trim());
        }
        if (req.name() != null) {
            lead.setName(req.name().isBlank() ? null : req.name().trim());
        }
        if (req.unitId() != null) {
            lead.setUnitId(req.unitId().isBlank() ? null : requireUnit(propertyId, req.unitId().trim()).getId());
        }
        lead.setUpdatedAt(Instant.now());
        viewingLeadRepository.save(lead);

        auditService.success("RENT_VIEWING_LEAD_UPDATED", "rent_viewing_lead", leadId,
                Map.of("propertyId", propertyId, "status", lead.getStatus(), "by", account.getEmail()));
        return RentDtos.ViewingLeadResponse.from(lead);
    }

    private static String normalizeLeadStatus(String status) {
        String s = status.trim().toUpperCase();
        if (!LEAD_STATUSES.contains(s)) {
            throw new ApiException(400, "Invalid status: " + status
                    + ". Must be one of INTERESTED, SCHEDULED, APPLIED, ACCEPTED, REJECTED, PAID_VIEW");
        }
        return s;
    }

    // ── Ad-hoc charges (utilities / other / deposit) ──────────────────────────

    /**
     * Creates a non-rent charge for a tenant. The charge gets a unique synthetic
     * period label (e.g. {@code 2026-12-UTILITY-A1B2C3}) so it never collides with the
     * tenant's rent cycle charge, and is collectable through the normal payment flow.
     */
    @Transactional
    public RentDtos.ChargeResponse createAdhocCharge(
            RentAccount account, String propertyId, RentDtos.AdhocChargeRequest req) {

        RentProperty property = propertyService.requireProperty(propertyId);
        propertyService.requireManagerAccess(account, property);
        RentUnit unit = requireUnit(propertyId, req.unitId().trim());

        RentTenant tenant = tenantRepository.findById(req.tenantId().trim())
                .orElseThrow(() -> new ApiException(404, "Tenant not found"));
        if (!tenant.getUnit().getId().equals(unit.getId())) {
            throw new ApiException(400, "Tenant does not belong to this unit");
        }

        String type = req.chargeType().trim().toUpperCase();
        if (!ADHOC_CHARGE_TYPES.contains(type)) {
            throw new ApiException(400, "Invalid chargeType: " + req.chargeType()
                    + ". Must be UTILITY, OTHER or DEPOSIT (rent charges are generated from leases)");
        }

        LocalDate dueDate;
        try {
            dueDate = req.dueDate() != null && !req.dueDate().isBlank()
                    ? LocalDate.parse(req.dueDate().trim())
                    : LocalDate.now(KAMPALA);
        } catch (java.time.format.DateTimeParseException e) {
            throw new ApiException(400, "Invalid dueDate (expected YYYY-MM-DD): " + req.dueDate());
        }

        String periodLabel = YearMonth.from(dueDate) + "-" + type + "-"
                + UUID.randomUUID().toString().replace("-", "").substring(0, 6).toUpperCase();

        RentCharge charge = new RentCharge();
        charge.setTenant(tenant);
        charge.setUnit(unit);
        charge.setAmount(req.amount());
        charge.setCurrency(property.getCurrency());
        charge.setPeriodLabel(periodLabel);
        charge.setDueDate(dueDate);
        charge.setStatus(RentChargeStatus.UNPAID);
        charge.setChargeType(type);
        charge.setLabel(req.label() != null && !req.label().isBlank()
                ? req.label().trim()
                : type.charAt(0) + type.substring(1).toLowerCase() + " charge");
        charge.setCreatedAt(Instant.now());
        charge.setCreatedBy(account.getEmail());
        leaseRepository.findByUnit_IdAndStatus(unit.getId(), RentLeaseStatus.ACTIVE)
                .filter(l -> l.getTenant().getId().equals(tenant.getId()))
                .ifPresent(charge::setLease);

        RentDtos.ChargeResponse result = RentDtos.ChargeResponse.from(chargeRepository.save(charge));
        auditService.success("RENT_ADHOC_CHARGE_CREATED", "rent_charge", String.valueOf(result.id()),
                Map.of("propertyId", propertyId, "unitId", unit.getId(), "tenantId", tenant.getId(),
                       "chargeType", type, "amount", req.amount(), "by", account.getEmail()));
        return result;
    }

    /**
     * Bills every occupied unit on the property the same utility/other amount
     * (property-level config action — not per-unit).
     */
    @Transactional
    public RentDtos.PropertyUtilityChargeResponse createUtilityChargeForOccupied(
            RentAccount account, String propertyId, RentDtos.PropertyUtilityChargeRequest req) {

        RentProperty property = propertyService.requireProperty(propertyId);
        propertyService.requireManagerAccess(account, property);

        String type = req.chargeType() != null && !req.chargeType().isBlank()
                ? req.chargeType().trim().toUpperCase()
                : "UTILITY";
        if (!type.equals("UTILITY") && !type.equals("OTHER")) {
            throw new ApiException(400, "chargeType must be UTILITY or OTHER");
        }
        if (req.amount() < 1) {
            throw new ApiException(400, "Amount must be at least 1");
        }

        List<RentUnit> occupied = unitRepository.findByPropertyIdWithTenants(propertyId).stream()
                .filter(u -> u.getActiveTenant() != null)
                .toList();
        if (occupied.isEmpty()) {
            throw new ApiException(400, "No occupied units to bill on this property");
        }

        List<RentDtos.ChargeResponse> created = new ArrayList<>();
        for (RentUnit unit : occupied) {
            RentTenant tenant = unit.getActiveTenant();
            created.add(createAdhocCharge(account, propertyId, new RentDtos.AdhocChargeRequest(
                    tenant.getId(),
                    unit.getId(),
                    req.amount(),
                    type,
                    req.label(),
                    req.dueDate())));
        }

        auditService.success("RENT_PROPERTY_UTILITY_CHARGED", "rent_property", propertyId,
                Map.of("chargedUnits", created.size(), "amountEach", req.amount(),
                       "chargeType", type, "by", account.getEmail()));
        return new RentDtos.PropertyUtilityChargeResponse(created.size(), req.amount(), created);
    }

    // ── Move-in / move-out checklists ─────────────────────────────────────────

    /**
     * Returns the checklist for a lease, creating it with the default items on first
     * access. Safe against two concurrent first requests (unique lease + type).
     */
    public RentDtos.ChecklistResponse getChecklist(
            RentAccount account, String propertyId, String leaseId, String type) {
        RentProperty property = propertyService.requireProperty(propertyId);
        propertyService.requireAnyAccess(account, property);
        String checklistType = normalizeChecklistType(type);

        try {
            return transactionTemplate.execute(s -> getOrCreateChecklist(propertyId, leaseId, checklistType));
        } catch (DataIntegrityViolationException e) {
            // Lost the race with a concurrent first request — the checklist exists now.
            return transactionTemplate.execute(s -> getOrCreateChecklist(propertyId, leaseId, checklistType));
        }
    }

    @Transactional
    public RentDtos.ChecklistResponse updateChecklistItem(
            RentAccount account, String propertyId, String leaseId,
            String checklistId, String itemId, boolean done) {
        RentProperty property = propertyService.requireProperty(propertyId);
        propertyService.requireManagerAccess(account, property);

        RentChecklist checklist = checklistRepository.findById(checklistId)
                .filter(c -> c.getPropertyId().equals(propertyId) && c.getLeaseId().equals(leaseId))
                .orElseThrow(() -> new ApiException(404, "Checklist not found"));
        RentChecklistItem item = checklistItemRepository.findById(itemId)
                .filter(i -> i.getChecklistId().equals(checklistId))
                .orElseThrow(() -> new ApiException(404, "Checklist item not found"));

        item.setDone(done);
        checklistItemRepository.save(item);
        return toChecklistResponse(checklist);
    }

    private RentDtos.ChecklistResponse getOrCreateChecklist(
            String propertyId, String leaseId, String checklistType) {
        RentLease lease = leaseRepository.findByIdWithDetails(leaseId)
                .orElseThrow(() -> new ApiException(404, "Lease not found"));
        if (!lease.getUnit().getProperty().getId().equals(propertyId)) {
            throw new ApiException(403, "Lease does not belong to this property");
        }

        RentChecklist checklist = checklistRepository
                .findByLeaseIdAndChecklistType(leaseId, checklistType)
                .orElse(null);
        if (checklist == null) {
            checklist = new RentChecklist();
            checklist.setId(UUID.randomUUID().toString());
            checklist.setChecklistType(checklistType);
            checklist.setLeaseId(leaseId);
            checklist.setPropertyId(propertyId);
            checklist.setUnitId(lease.getUnit().getId());
            checklist.setCreatedAt(Instant.now());
            checklist = checklistRepository.saveAndFlush(checklist);

            List<String> labels = "MOVE_IN".equals(checklistType) ? MOVE_IN_ITEMS : MOVE_OUT_ITEMS;
            for (int i = 0; i < labels.size(); i++) {
                RentChecklistItem item = new RentChecklistItem();
                item.setId(UUID.randomUUID().toString());
                item.setChecklistId(checklist.getId());
                item.setLabel(labels.get(i));
                item.setSortOrder(i);
                // Deposit was already confirmed at assignment / via the ledger.
                item.setDone("Deposit received".equals(labels.get(i)) && lease.isSecurityDepositReceived());
                checklistItemRepository.save(item);
            }
        }
        return toChecklistResponse(checklist);
    }

    private RentDtos.ChecklistResponse toChecklistResponse(RentChecklist checklist) {
        List<RentDtos.ChecklistItemResponse> items =
                checklistItemRepository.findByChecklistIdOrderBySortOrderAsc(checklist.getId()).stream()
                        .map(RentDtos.ChecklistItemResponse::from)
                        .toList();
        int done = (int) items.stream().filter(RentDtos.ChecklistItemResponse::done).count();
        return new RentDtos.ChecklistResponse(
                checklist.getId(), checklist.getChecklistType(), checklist.getLeaseId(),
                checklist.getPropertyId(), checklist.getUnitId(), done, items.size(), items);
    }

    private static String normalizeChecklistType(String type) {
        String t = type == null ? "" : type.trim().toUpperCase();
        if (!t.equals("MOVE_IN") && !t.equals("MOVE_OUT")) {
            throw new ApiException(400, "Invalid type: " + type + ". Must be MOVE_IN or MOVE_OUT");
        }
        return t;
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private RentUnit requireUnit(String propertyId, String unitId) {
        return unitRepository.findById(unitId)
                .filter(u -> u.getProperty().getId().equals(propertyId))
                .orElseThrow(() -> new ApiException(404, "Unit not found"));
    }
}
