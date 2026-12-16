package com.scanny.service;

import com.scanny.dto.PropertyBroadcastDtos.CreateBroadcastRequest;
import com.scanny.entity.RentCharge;
import com.scanny.entity.RentTenant;
import com.scanny.entity.RentUnit;
import com.scanny.repository.RentChargeRepository;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Automatically notifies tenants as soon as their rent is due — no manager click needed.
 *
 * <p>Every few minutes (daytime only, Africa/Kampala) it finds open charges whose due date
 * has arrived (or passed) and creates ONE urgent broadcast per charge
 * (in-app + WhatsApp). The Urgent Dispatch Queue then just shows the delivery state:
 * Notified → Delivered → Seen, which the WhatsApp status webhook and the tenant inbox fill in.
 *
 * <p>Each charge is notified exactly once ({@code property_broadcasts.source_charge_id}),
 * so restarts and repeated runs never double-send.
 */
@Component
@ConditionalOnProperty(value = "scanny.scheduling.enabled", havingValue = "true", matchIfMissing = true)
public class OverdueRentAutoNotifier {

    private static final Logger log = LoggerFactory.getLogger(OverdueRentAutoNotifier.class);
    private static final ZoneId KAMPALA = ZoneId.of("Africa/Kampala");

    private final RentChargeRepository chargeRepository;
    private final PropertyBroadcastService broadcastService;

    @Value("${scanny.rent.auto-notify.enabled:true}")
    private boolean enabled;

    /** Ignore very old arrears so switching this on never blasts stale debts. */
    @Value("${scanny.rent.auto-notify.max-days-overdue:60}")
    private int maxDaysOverdue;

    /** Only send between these local hours (inclusive start, exclusive end). */
    @Value("${scanny.rent.auto-notify.start-hour:8}")
    private int startHour;

    @Value("${scanny.rent.auto-notify.end-hour:20}")
    private int endHour;

    public OverdueRentAutoNotifier(
            RentChargeRepository chargeRepository, PropertyBroadcastService broadcastService) {
        this.chargeRepository = chargeRepository;
        this.broadcastService = broadcastService;
    }

    /** Catch up right after startup instead of waiting for the next tick. */
    @org.springframework.context.event.EventListener(org.springframework.boot.context.event.ApplicationReadyEvent.class)
    public void onStartup() {
        run();
    }

    @Scheduled(cron = "${scanny.rent.auto-notify.cron:0 */5 * * * *}", zone = "Africa/Kampala")
    public void run() {
        if (!enabled) return;
        int hour = LocalTime.now(KAMPALA).getHour();
        if (hour < startHour || hour >= endHour) return;
        try {
            int sent = notifyOverdueTenants(LocalDate.now(KAMPALA));
            if (sent > 0) log.info("[Rent] Auto-notified {} overdue tenant(s)", sent);
        } catch (Exception e) {
            log.error("[Rent] Auto overdue notifier failed", e);
        }
    }

    /** @return number of tenants notified in this pass */
    int notifyOverdueTenants(LocalDate today) {
        List<RentCharge> due = chargeRepository.findPastDueForAutoNotify(today, today.minusDays(maxDaysOverdue));
        int sent = 0;
        for (RentCharge charge : due) {
            try {
                if (notifyOne(charge, today)) sent++;
            } catch (Exception e) {
                log.warn("[Rent] Auto-notify failed for charge {}: {}", charge.getId(), e.getMessage());
            }
        }
        return sent;
    }

    private boolean notifyOne(RentCharge charge, LocalDate today) {
        RentUnit unit = charge.getUnit();
        RentTenant tenant = charge.getTenant();
        if (unit == null || tenant == null || !tenant.isActive()) return false;

        // Notify as soon as the due date arrives (the grace period only affects the OVERDUE label).
        long outstanding = charge.getOutstandingAmount();
        if (outstanding <= 0) return false;

        long daysLate = Math.max(0, ChronoUnit.DAYS.between(charge.getDueDate(), today));
        String propName = unit.getProperty().getName();
        String when = daysLate == 0
                ? "is due today."
                : "is " + daysLate + " day" + (daysLate == 1 ? "" : "s") + " overdue.";
        String body = String.join("\n",
                "Hi " + (tenant.getName() != null ? tenant.getName().trim() : "there") + ",",
                "",
                "This is a reminder that rent for Unit " + unit.getUnitNumber() + " at " + propName
                        + " " + when,
                "",
                "Outstanding: " + String.format(Locale.US, "%,d", outstanding) + " "
                        + (charge.getCurrency() != null ? charge.getCurrency() : "UGX"),
                "Due date: " + charge.getDueDate(),
                "",
                "Please pay as soon as possible using your unit QR code or payment link.",
                "",
                "— " + propName);

        CreateBroadcastRequest req = new CreateBroadcastRequest(
                (daysLate == 0 ? "Rent due today" : "Rent overdue") + " · Unit " + unit.getUnitNumber(),
                body,
                "URGENT",
                true,   // WhatsApp
                false,  // email
                null,   // send now
                "UNIT_IDS",
                List.of(unit.getId()));

        return broadcastService.createAutomatedBroadcast(unit.getProperty().getId(), req, charge.getId()) != null;
    }
}
