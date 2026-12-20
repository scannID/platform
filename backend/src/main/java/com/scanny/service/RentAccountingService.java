package com.scanny.service;

import com.scanny.dto.RentDtos;
import com.scanny.entity.RentAccount;
import com.scanny.entity.RentExpense;
import com.scanny.entity.RentPayment;
import com.scanny.entity.RentProperty;
import com.scanny.exception.ApiException;
import com.scanny.repository.RentChargeRepository;
import com.scanny.repository.RentDepositLedgerRepository;
import com.scanny.repository.RentExpenseRepository;
import com.scanny.repository.RentPaymentRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Simple property accounting: rent collected, outstanding, deposits, and
 * manual expenses — no full double-entry journal required for managers.
 */
@Service
public class RentAccountingService {

    private final RentPropertyService propertyService;
    private final RentPaymentRepository paymentRepository;
    private final RentChargeRepository chargeRepository;
    private final RentDepositLedgerRepository depositLedgerRepository;
    private final RentExpenseRepository expenseRepository;

    public RentAccountingService(
            RentPropertyService propertyService,
            RentPaymentRepository paymentRepository,
            RentChargeRepository chargeRepository,
            RentDepositLedgerRepository depositLedgerRepository,
            RentExpenseRepository expenseRepository) {
        this.propertyService = propertyService;
        this.paymentRepository = paymentRepository;
        this.chargeRepository = chargeRepository;
        this.depositLedgerRepository = depositLedgerRepository;
        this.expenseRepository = expenseRepository;
    }

    @Transactional(readOnly = true)
    public RentDtos.PropertyAccountingSummary getSummary(
            RentAccount account, String propertyId, LocalDate from, LocalDate to) {
        RentProperty property = propertyService.requireProperty(propertyId);
        propertyService.requireAnyAccess(account, property);

        ZoneId zone = zoneOf(property);
        Instant fromInst = from != null ? from.atStartOfDay(zone).toInstant() : Instant.EPOCH;
        Instant toInst = to != null
                ? to.plusDays(1).atStartOfDay(zone).toInstant()
                : Instant.now().plusSeconds(86400);

        List<RentPayment> payments = paymentRepository.findCompletedByPropertyIdAndPaidAtBetween(
                propertyId, fromInst, toInst);
        long rentCollected = payments.stream().mapToLong(RentPayment::getAmount).sum();
        long depositMgmtCut = depositLedgerRepository.sumManagementFeeByPropertyIdBetween(
                propertyId, fromInst, toInst);
        long depositPlatCut = depositLedgerRepository.sumPlatformCutByPropertyIdBetween(
                propertyId, fromInst, toInst);
        long managementCut = payments.stream().mapToLong(RentPayment::getManagementFeeAmount).sum() + depositMgmtCut;
        long platformCut = payments.stream().mapToLong(RentPayment::getPlatformCutAmount).sum() + depositPlatCut;
        long netManagerCut = Math.max(0L, managementCut - platformCut);
        long paymentCount = payments.size();

        long outstanding = 0;
        long overdueOutstanding = 0;
        for (var charge : chargeRepository.findOpenWithPaymentsByPropertyId(propertyId)) {
            long due = charge.getOutstandingAmount();
            outstanding += due;
            if (charge.getStatus() != null && "OVERDUE".equals(charge.getStatus().name())) {
                overdueOutstanding += due;
            }
        }

        long depositsHeld = depositLedgerRepository.sumHeldByPropertyIds(List.of(propertyId));
        long depositsRefunded = depositLedgerRepository.sumRefundedByPropertyIds(List.of(propertyId));

        LocalDate expenseFrom = from != null ? from : LocalDate.of(1970, 1, 1);
        LocalDate expenseTo = to != null ? to.plusDays(1) : LocalDate.now().plusDays(1);
        long expenses = expenseRepository.sumByPropertyIdBetween(propertyId, expenseFrom, expenseTo);
        long expenseCount = expenseRepository
                .findByPropertyIdAndSpentOnGreaterThanEqualAndSpentOnLessThanOrderBySpentOnDesc(
                        propertyId, expenseFrom, expenseTo)
                .size();

        return new RentDtos.PropertyAccountingSummary(
                property.getId(),
                property.getName(),
                property.getCurrency() != null ? property.getCurrency() : "UGX",
                rentCollected,
                outstanding,
                overdueOutstanding,
                depositsHeld,
                depositsRefunded,
                expenses,
                rentCollected - expenses,
                paymentCount,
                expenseCount,
                from != null ? from.toString() : null,
                to != null ? to.toString() : null,
                property.getManagementFeePercent(),
                property.getPlatformSharePercent(),
                managementCut,
                platformCut,
                netManagerCut);
    }

    @Transactional(readOnly = true)
    public RentDtos.PropertyAccountingLedgerResponse getLedger(
            RentAccount account, String propertyId, LocalDate from, LocalDate to, int page, int size) {
        RentProperty property = propertyService.requireProperty(propertyId);
        propertyService.requireAnyAccess(account, property);

        ZoneId zone = zoneOf(property);
        Instant fromInst = from != null ? from.atStartOfDay(zone).toInstant() : Instant.EPOCH;
        Instant toInst = to != null
                ? to.plusDays(1).atStartOfDay(zone).toInstant()
                : Instant.now().plusSeconds(86400);
        LocalDate expenseFrom = from != null ? from : LocalDate.of(1970, 1, 1);
        LocalDate expenseTo = to != null ? to.plusDays(1) : LocalDate.now().plusDays(1);

        List<RentDtos.PropertyAccountingEntry> rows = new ArrayList<>();

        for (RentPayment p : paymentRepository.findCompletedByPropertyIdAndPaidAtBetween(
                propertyId, fromInst, toInst)) {
            String unitNumber = p.getCharge() != null && p.getCharge().getUnit() != null
                    ? p.getCharge().getUnit().getUnitNumber()
                    : null;
            String tenant = p.getCharge() != null && p.getCharge().getTenant() != null
                    ? p.getCharge().getTenant().getName()
                    : null;
            rows.add(new RentDtos.PropertyAccountingEntry(
                    "PAY-" + p.getId(),
                    "RENT",
                    p.getAmount(),
                    "Rent collected" + (tenant != null ? " · " + tenant : ""),
                    p.getCharge() != null ? p.getCharge().getPeriodLabel() : null,
                    unitNumber,
                    p.getPaidAt() != null ? p.getPaidAt().toString() : null,
                    p.getRecordedBy() != null ? p.getRecordedBy() : p.getCreatedBy()));
        }

        for (RentExpense e : expenseRepository
                .findByPropertyIdAndSpentOnGreaterThanEqualAndSpentOnLessThanOrderBySpentOnDesc(
                        propertyId, expenseFrom, expenseTo)) {
            rows.add(new RentDtos.PropertyAccountingEntry(
                    e.getId(),
                    "EXPENSE",
                    e.getAmount(),
                    e.getCategory(),
                    e.getNote(),
                    null,
                    e.getSpentOn() != null ? e.getSpentOn().atStartOfDay(zone).toInstant().toString() : null,
                    e.getCreatedBy()));
        }

        rows.sort(Comparator.comparing(
                (RentDtos.PropertyAccountingEntry e) -> e.createdAt() != null ? e.createdAt() : "",
                Comparator.reverseOrder()));

        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(1, size), 100);
        int fromIdx = safePage * safeSize;
        int toIdx = Math.min(rows.size(), fromIdx + safeSize);
        List<RentDtos.PropertyAccountingEntry> slice =
                fromIdx >= rows.size() ? List.of() : rows.subList(fromIdx, toIdx);
        int totalPages = rows.isEmpty() ? 0 : (int) Math.ceil(rows.size() / (double) safeSize);

        return new RentDtos.PropertyAccountingLedgerResponse(
                slice, safePage, safeSize, rows.size(), totalPages);
    }

    @Transactional
    public RentDtos.PropertyExpenseResponse createExpense(
            RentAccount account, String propertyId, RentDtos.CreatePropertyExpenseRequest req) {
        RentProperty property = propertyService.requireProperty(propertyId);
        propertyService.requireManagerAccess(account, property);

        if (req.amount() < 1) {
            throw new ApiException(400, "Amount must be at least 1");
        }
        String category = req.category().trim();
        if (category.isEmpty()) {
            throw new ApiException(400, "Category is required");
        }

        LocalDate spentOn = LocalDate.now(zoneOf(property));
        if (req.spentOn() != null && !req.spentOn().isBlank()) {
            spentOn = LocalDate.parse(req.spentOn().trim());
        }

        RentExpense expense = new RentExpense();
        expense.setId("REX-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12).toUpperCase(Locale.ROOT));
        expense.setPropertyId(propertyId);
        expense.setAmount(req.amount());
        expense.setCategory(category);
        expense.setNote(req.note() != null ? req.note().trim() : null);
        expense.setSpentOn(spentOn);
        expense.setCreatedAt(Instant.now());
        expense.setCreatedBy(account.getEmail());
        expenseRepository.save(expense);

        return new RentDtos.PropertyExpenseResponse(
                expense.getId(),
                expense.getPropertyId(),
                expense.getAmount(),
                expense.getCategory(),
                expense.getNote(),
                expense.getSpentOn(),
                expense.getCreatedAt(),
                expense.getCreatedBy());
    }

    @Transactional(readOnly = true)
    public List<RentDtos.PropertyExpenseResponse> listExpenses(
            RentAccount account, String propertyId) {
        RentProperty property = propertyService.requireProperty(propertyId);
        propertyService.requireAnyAccess(account, property);
        return expenseRepository
                .findByPropertyIdOrderBySpentOnDescCreatedAtDesc(propertyId, PageRequest.of(0, 100))
                .stream()
                .map(e -> new RentDtos.PropertyExpenseResponse(
                        e.getId(), e.getPropertyId(), e.getAmount(), e.getCategory(),
                        e.getNote(), e.getSpentOn(), e.getCreatedAt(), e.getCreatedBy()))
                .toList();
    }

    private static ZoneId zoneOf(RentProperty property) {
        try {
            return ZoneId.of(property.getTimezone() != null ? property.getTimezone() : "Africa/Kampala");
        } catch (Exception e) {
            return ZoneId.of("Africa/Kampala");
        }
    }
}
