package com.scanny.config;

import com.scanny.entity.RentCharge;
import com.scanny.entity.RentPayment;
import com.scanny.entity.RentTenant;
import com.scanny.model.enums.RentChargeStatus;
import com.scanny.model.enums.RentPaymentMethod;
import com.scanny.model.enums.RentPaymentStatus;
import com.scanny.repository.RentChargeRepository;
import com.scanny.repository.RentPaymentRepository;
import com.scanny.repository.RentTenantRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * H2-only: gives the bulk-seeded tenants (Qtyiema, Lakeview, ...) a paid rent history so the
 * tenant calendar shows green ticks on every day they have lived in the unit.
 *
 * <p>Due dates always use the move-in anniversary day (same rule as real leases), never a
 * hardcoded day-of-month.
 *
 * <p>The bulk seed only creates the current cycle's charge, so earlier months had no paid
 * charge and therefore no covered days. For each active tenant of a {@code RP-BULK-PROP-*}
 * property this adds one PAID rent charge (+ completed payment) per month from move-in up to
 * the earliest existing charge. Idempotent: re-running adds nothing once the history exists.
 */
@Component
@Profile("h2")
@Order(41)
public class DevRentBulkHistoryBackfillRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DevRentBulkHistoryBackfillRunner.class);
    private static final String PROPERTY_PREFIX = "RP-BULK-PROP-";
    private static final int MAX_HISTORY_MONTHS = 24;
    private static final ZoneId KAMPALA = ZoneId.of("Africa/Kampala");

    private final RentTenantRepository tenantRepository;
    private final RentChargeRepository chargeRepository;
    private final RentPaymentRepository paymentRepository;

    public DevRentBulkHistoryBackfillRunner(
            RentTenantRepository tenantRepository,
            RentChargeRepository chargeRepository,
            RentPaymentRepository paymentRepository) {
        this.tenantRepository = tenantRepository;
        this.chargeRepository = chargeRepository;
        this.paymentRepository = paymentRepository;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        long started = System.currentTimeMillis();
        int tenants = 0;
        int charges = 0;

        List<RentCharge> chargeBatch = new ArrayList<>(200);
        List<RentPayment> paymentBatch = new ArrayList<>(200);

        for (RentTenant tenant : tenantRepository.findByActiveTrue()) {
            if (tenant.getUnit() == null
                    || tenant.getUnit().getProperty() == null
                    || !tenant.getUnit().getProperty().getId().startsWith(PROPERTY_PREFIX)
                    || tenant.getMoveInDate() == null) {
                continue;
            }

            int dueDay = anniversaryDay(tenant);

            List<RentCharge> existing = chargeRepository.findByTenant_IdOrderByDueDateDesc(tenant.getId()).stream()
                    .filter(c -> "RENT".equals(c.getChargeType()))
                    .toList();
            YearMonth boundary;
            if (existing.isEmpty()) {
                YearMonth now = YearMonth.now(KAMPALA);
                LocalDate thisDue = now.atDay(Math.min(dueDay, now.lengthOfMonth()));
                boundary = thisDue.isAfter(LocalDate.now(KAMPALA)) ? now : now.plusMonths(1);
            } else {
                LocalDate earliest = existing.get(existing.size() - 1).getDueDate();
                boundary = YearMonth.from(earliest);
            }

            // First cycle ends one month after move-in (same day); never go back more than MAX_HISTORY_MONTHS.
            YearMonth first = YearMonth.from(tenant.getMoveInDate().plusMonths(1));
            YearMonth floor = boundary.minusMonths(MAX_HISTORY_MONTHS);
            if (first.isBefore(floor)) {
                first = floor;
            }

            long monthly = tenant.getUnit().getMonthlyAmount();
            boolean added = false;
            for (YearMonth ym = first; ym.isBefore(boundary); ym = ym.plusMonths(1)) {
                String label = ym.toString();
                if (chargeRepository.findByTenant_IdAndPeriodLabel(tenant.getId(), label).isPresent()) {
                    continue;
                }
                LocalDate due = ym.atDay(Math.min(dueDay, ym.lengthOfMonth()));

                RentCharge charge = new RentCharge();
                charge.setTenant(tenant);
                charge.setUnit(tenant.getUnit());
                charge.setAmount(monthly);
                charge.setCurrency("UGX");
                charge.setPeriodLabel(label);
                charge.setDueDate(due);
                charge.setPeriodStart(due.minusMonths(1));
                charge.setStatus(RentChargeStatus.PAID);
                charge.setChargeType("RENT");
                charge.setCreatedAt(Instant.now());
                charge.setCreatedBy("bulk-history");
                chargeBatch.add(charge);

                RentPayment payment = new RentPayment();
                payment.setCharge(charge);
                payment.setTransactionRef("HIST-" + tenant.getId() + "-" + label);
                payment.setAmount(monthly);
                payment.setCurrency("UGX");
                payment.setPaymentMethod(RentPaymentMethod.MOMO);
                payment.setStatus(RentPaymentStatus.Completed);
                payment.setPaidAt(due.minusDays(1).atTime(12, 0).atZone(KAMPALA).toInstant());
                payment.setRecordedBy("bulk-history");
                payment.setCreatedAt(Instant.now());
                payment.setCreatedBy("bulk-history");
                paymentBatch.add(payment);

                charges++;
                added = true;
            }
            if (added) {
                tenants++;
            }
            if (chargeBatch.size() >= 200) {
                flush(chargeBatch, paymentBatch);
            }
        }
        flush(chargeBatch, paymentBatch);

        if (charges > 0) {
            log.info("[DevRentBulkHistory] Added {} paid rent months for {} bulk-seeded tenants in {}ms",
                    charges, tenants, System.currentTimeMillis() - started);
        }
    }

    /** Prefer unit due-day (synced from move-in); fall back to move-in day. */
    private static int anniversaryDay(RentTenant tenant) {
        int fromUnit = tenant.getUnit().getDueDayOfMonth();
        if (fromUnit >= 1 && fromUnit <= 28) {
            return fromUnit;
        }
        return Math.min(28, Math.max(1, tenant.getMoveInDate().getDayOfMonth()));
    }

    private void flush(List<RentCharge> charges, List<RentPayment> payments) {
        if (!charges.isEmpty()) {
            chargeRepository.saveAll(charges);
            charges.clear();
        }
        if (!payments.isEmpty()) {
            paymentRepository.saveAll(payments);
            payments.clear();
        }
    }
}
