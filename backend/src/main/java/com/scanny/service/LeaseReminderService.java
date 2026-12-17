package com.scanny.service;

import com.scanny.entity.RentLease;
import com.scanny.entity.RentLeaseReminder;
import com.scanny.entity.RentProperty;
import com.scanny.entity.RentTenant;
import com.scanny.entity.RentUnit;
import com.scanny.model.enums.RentLeaseStatus;
import com.scanny.repository.RentLeaseReminderRepository;
import com.scanny.repository.RentLeaseRepository;
import com.scanny.rent.notification.NotificationSendResult;
import com.scanny.rent.notification.NotificationSender;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Queues lease messages to tenants: automatic "your lease ends soon" reminders and the
 * "notice to vacate" message sent the moment a manager issues a notice.
 *
 * <h3>Channel choice</h3>
 * Which channels are used is a single setting, so it can be changed without code:
 * <pre>scanny.rent.lease-reminder-channels = SMS | WHATSAPP | SMS,WHATSAPP | NONE</pre>
 * (env var {@code RENT_LEASE_REMINDER_CHANNELS}). One row is written per channel.
 *
 * <h3>Delivery</h3>
 * Rows are handed to the {@link NotificationSender} ({@code ChannelNotificationSender}):
 * WhatsApp via Meta rent templates, SMS via Africa's Talking when {@code CRM_SMS_MODE=live}.
 */
@Service
public class LeaseReminderService {

    private static final Logger log = LoggerFactory.getLogger(LeaseReminderService.class);

    /** How many days before the lease ends we remind the tenant. */
    private static final Set<Long> REMINDER_DAYS = Set.of(30L, 14L, 7L, 1L);

    private final RentLeaseRepository leaseRepository;
    private final RentLeaseReminderRepository reminderRepository;
    private final NotificationSender notificationSender;

    @Value("${scanny.rent.lease-reminder-channels:SMS,WHATSAPP}")
    private String channelsConfig;

    @Value("${scanny.customer-url:https://scanny.app}")
    private String customerUrl;

    public LeaseReminderService(
            RentLeaseRepository leaseRepository,
            RentLeaseReminderRepository reminderRepository,
            NotificationSender notificationSender) {
        this.leaseRepository = leaseRepository;
        this.reminderRepository = reminderRepository;
        this.notificationSender = notificationSender;
    }

    /** Parsed, validated channel list. Empty = lease reminders are switched off. */
    List<String> channels() {
        List<String> out = new ArrayList<>();
        if (channelsConfig == null) return out;
        for (String raw : channelsConfig.split(",")) {
            String c = raw.trim().toUpperCase(Locale.ROOT);
            if (c.equals("SMS") || c.equals("WHATSAPP")) {
                if (!out.contains(c)) out.add(c);
            }
        }
        return out;
    }

    // ── Daily job ─────────────────────────────────────────────────────────────

    /**
     * Queues a reminder for every ACTIVE lease ending in 30, 14, 7 or 1 day(s).
     * Idempotent — safe to run more than once a day.
     *
     * @return number of reminder rows created
     */
    @Transactional
    public int queueLeaseEndReminders(LocalDate today) {
        List<String> channels = channels();
        if (channels.isEmpty()) return 0;

        int created = 0;
        for (RentLease lease : leaseRepository.findByStatus(RentLeaseStatus.ACTIVE)) {
            if (lease.getLeaseEnd() == null) continue;
            long daysLeft = today.until(lease.getLeaseEnd(), ChronoUnit.DAYS);
            if (!REMINDER_DAYS.contains(daysLeft)) continue;

            RentTenant tenant = lease.getTenant();
            if (tenant == null || !tenant.isActive() || isBlank(tenant.getPhone())) continue;

            String eventType = "LEASE_END_" + daysLeft + "D";
            String body = buildLeaseEndBody(lease, daysLeft);
            for (String channel : channels) {
                created += queue(lease, eventType, channel, tenant.getPhone(), body) ? 1 : 0;
            }
        }
        log.debug("[LeaseReminder] Created {} lease-end reminder row(s)", created);
        return created;
    }

    // ── Notice to vacate ──────────────────────────────────────────────────────

    /**
     * Messages the tenant right away when a manager issues a notice. The event type carries the
     * move-out date, so re-issuing the same notice does not spam, but a changed date notifies again.
     * Never throws: a messaging problem must not roll back the notice itself.
     */
    @Transactional
    public void queueNoticeGiven(RentLease lease) {
        try {
            List<String> channels = channels();
            RentTenant tenant = lease.getTenant();
            if (channels.isEmpty() || lease.getNoticeEffectiveDate() == null) return;
            if (tenant == null || isBlank(tenant.getPhone())) return;

            String eventType = "NOTICE_" + lease.getNoticeEffectiveDate();
            String body = buildNoticeBody(lease);
            for (String channel : channels) {
                queue(lease, eventType, channel, tenant.getPhone(), body);
            }
        } catch (RuntimeException e) {
            log.warn("[LeaseReminder] Could not queue notice message for lease {}: {}", lease.getId(), e.getMessage());
        }
    }

    /** Tells the tenant their tenancy was ended by the manager. Never throws. */
    @Transactional
    public void queueTerminated(RentLease lease) {
        try {
            List<String> channels = channels();
            RentTenant tenant = lease.getTenant();
            if (channels.isEmpty() || tenant == null || isBlank(tenant.getPhone())) return;
            RentUnit unit = lease.getUnit();
            String body = String.format(
                    "Lease ended - %s, Unit %s.%nYour property manager has ended your tenancy. "
                            + "Please contact them to arrange move-out and any final payments.",
                    unit.getProperty().getName(), unit.getUnitNumber());
            for (String channel : channels) {
                queue(lease, "TERMINATED", channel, tenant.getPhone(), body);
            }
        } catch (RuntimeException e) {
            log.warn("[LeaseReminder] Could not queue termination message for lease {}: {}", lease.getId(), e.getMessage());
        }
    }

    // ── Automatic renewal ─────────────────────────────────────────────────────

    /**
     * Tells the tenant their lease was renewed because they paid. Event type carries the new
     * end date, so each renewal is announced once. Never throws.
     */
    @Transactional
    public void queueAutoRenewed(RentLease lease, int monthsAdded) {
        try {
            List<String> channels = channels();
            RentTenant tenant = lease.getTenant();
            if (channels.isEmpty() || tenant == null || isBlank(tenant.getPhone())) return;

            RentUnit unit = lease.getUnit();
            String body = String.format(
                    "Lease renewed - %s, Unit %s.%nThanks for your payment. Your lease has been renewed "
                            + "by %d month%s and now runs until %s.%nIf you do not wish to continue, "
                            + "please contact your property manager.%nYour account: %s",
                    unit.getProperty().getName(), unit.getUnitNumber(), monthsAdded,
                    monthsAdded == 1 ? "" : "s", lease.getLeaseEnd(), accountUrl(lease));
            String eventType = "AUTO_RENEWED_" + lease.getLeaseEnd();
            for (String channel : channels) {
                queue(lease, eventType, channel, tenant.getPhone(), body);
            }
        } catch (RuntimeException e) {
            log.warn("[LeaseReminder] Could not queue renewal message for lease {}: {}", lease.getId(), e.getMessage());
        }
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private boolean queue(RentLease lease, String eventType, String channel, String recipient, String body) {
        if (reminderRepository.existsByLease_IdAndEventTypeAndChannel(lease.getId(), eventType, channel)) {
            return false;
        }
        RentLeaseReminder row = new RentLeaseReminder();
        row.setId(UUID.randomUUID().toString());
        row.setLease(lease);
        row.setEventType(eventType);
        row.setChannel(channel);
        row.setRecipient(recipient);
        row.setBody(body);
        row.setCreatedAt(Instant.now());
        row.setDeliveryStatus("PENDING");
        reminderRepository.save(row);
        dispatch(row);
        return true;
    }

    /** Retries lease reminder rows that never got {@code sentAt}. */
    @Transactional
    public int retryUnsent() {
        int sent = 0;
        for (RentLeaseReminder row : reminderRepository.findUnsent()) {
            if (dispatch(row)) {
                sent++;
            }
        }
        return sent;
    }

    private boolean dispatch(RentLeaseReminder row) {
        NotificationSendResult result = notificationSender.send(
                row.getChannel(),
                row.getRecipient(),
                "",
                row.getBody(),
                "RENT_LEASE:" + row.getId());
        if (result.isSent() || result.status() == NotificationSendResult.Status.SKIPPED) {
            row.setSentAt(Instant.now());
            row.setDeliveryStatus(result.status().name());
            row.setLastError(result.errorMessage());
            reminderRepository.save(row);
            return result.isSent();
        }
        row.setDeliveryStatus("FAILED");
        row.setLastError(result.errorMessage());
        reminderRepository.save(row);
        return false;
    }

    private String buildLeaseEndBody(RentLease lease, long daysLeft) {
        RentUnit unit = lease.getUnit();
        RentProperty prop = unit.getProperty();
        String when = daysLeft == 1 ? "tomorrow" : "in " + daysLeft + " days";
        String move = lease.getNoticeEffectiveDate() != null
                ? "Your move-out date is " + lease.getNoticeEffectiveDate() + "."
                : "Your lease renews automatically when you pay the next month's rent. "
                        + "If you plan to move out, please tell your property manager.";
        return String.format(
                "Lease reminder - %s, Unit %s.%nYour lease ends %s (%s). %s%nYour account: %s",
                prop.getName(), unit.getUnitNumber(), when, lease.getLeaseEnd(), move, accountUrl(lease));
    }

    private String buildNoticeBody(RentLease lease) {
        RentUnit unit = lease.getUnit();
        RentProperty prop = unit.getProperty();
        String reasonLine = lease.getNoticeReason() != null && !lease.getNoticeReason().isBlank()
                ? "\nReason: " + lease.getNoticeReason().trim()
                : "";
        return String.format(
                "Notice to vacate - %s, Unit %s.%nYour property manager has issued a notice. "
                        + "Your move-out date is %s.%s%nView the notice: %s",
                prop.getName(), unit.getUnitNumber(), lease.getNoticeEffectiveDate(), reasonLine, accountUrl(lease));
    }

    private String accountUrl(RentLease lease) {
        return customerUrl + "/rent/pay/" + lease.getTenant().getPayToken();
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }
}
