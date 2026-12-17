package com.scanny.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.scanny.entity.RentCharge;
import com.scanny.entity.RentProperty;
import com.scanny.entity.RentTenant;
import com.scanny.entity.RentUnit;
import com.scanny.model.enums.RentChargeStatus;
import com.scanny.repository.RentChargeRepository;
import com.scanny.repository.RentNotificationRepository;
import com.scanny.rent.notification.NotificationSendResult;
import com.scanny.rent.notification.NotificationSender;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class RentReminderSchedulerLateFeeTest {

    @Mock private RentChargeRepository chargeRepository;
    @Mock private RentNotificationRepository notificationRepository;
    @Mock private NotificationSender notificationSender;
    @Mock private LeaseReminderService leaseReminderService;

    private RentReminderScheduler scheduler;

    @BeforeEach
    void setUp() {
        scheduler = new RentReminderScheduler(
                chargeRepository, notificationRepository, notificationSender, leaseReminderService);
        ReflectionTestUtils.setField(scheduler, "customerUrl", "http://localhost");
        when(notificationRepository.findUnsent()).thenReturn(List.of());
        when(leaseReminderService.retryUnsent()).thenReturn(0);
        when(leaseReminderService.queueLeaseEndReminders(any())).thenReturn(0);
    }

    @Test
    void markOverdue_createsFlatLateFeeOnce() {
        RentProperty property = propertyWithLateFee("FLAT", 10_000L, 0);
        RentCharge rent = rentCharge(property, 500_000L, LocalDate.now().minusDays(5), 0);

        when(chargeRepository.findAllOverdue(any())).thenReturn(List.of(rent));
        when(chargeRepository.existsByTenant_IdAndPeriodLabel(anyString(), anyString())).thenReturn(false);
        when(chargeRepository.save(any(RentCharge.class))).thenAnswer(inv -> {
            RentCharge c = inv.getArgument(0);
            if (c.getId() == null) c.setId(99L);
            return c;
        });

        scheduler.runDailyJobs();

        ArgumentCaptor<RentCharge> captor = ArgumentCaptor.forClass(RentCharge.class);
        verify(chargeRepository, org.mockito.Mockito.atLeast(2)).save(captor.capture());

        assertThat(rent.getStatus()).isEqualTo(RentChargeStatus.OVERDUE);
        RentCharge late = captor.getAllValues().stream()
                .filter(c -> "LATE_FEE".equals(c.getChargeType()))
                .findFirst()
                .orElseThrow();
        assertThat(late.getAmount()).isEqualTo(10_000L);
        assertThat(late.getPeriodLabel()).contains("LATE_FEE");
    }

    @Test
    void markOverdue_skipsLateFeeWhenNoneConfigured() {
        RentProperty property = propertyWithLateFee("NONE", 0, 0);
        RentCharge rent = rentCharge(property, 500_000L, LocalDate.now().minusDays(5), 0);

        when(chargeRepository.findAllOverdue(any())).thenReturn(List.of(rent));
        when(chargeRepository.save(any(RentCharge.class))).thenAnswer(inv -> inv.getArgument(0));

        scheduler.runDailyJobs();

        verify(chargeRepository, never()).existsByTenant_IdAndPeriodLabel(anyString(), anyString());
        assertThat(rent.getStatus()).isEqualTo(RentChargeStatus.OVERDUE);
    }

    @Test
    void markOverdue_usesPropertyGraceWhenUnitGraceIsZero() {
        RentProperty property = propertyWithLateFee("NONE", 0, 7);
        RentCharge rent = rentCharge(property, 500_000L, LocalDate.now().minusDays(3), 0);

        when(chargeRepository.findAllOverdue(any())).thenReturn(List.of(rent));

        scheduler.runDailyJobs();

        // Still within property grace (7 days) — should not flip
        assertThat(rent.getStatus()).isNotEqualTo(RentChargeStatus.OVERDUE);
        verify(chargeRepository, never()).save(any());
    }

    @Test
    void markOverdue_idempotentLateFee() {
        RentProperty property = propertyWithLateFee("PERCENT", 500L, 0); // 5%
        RentCharge rent = rentCharge(property, 200_000L, LocalDate.now().minusDays(2), 0);
        rent.setId(42L);

        when(chargeRepository.findAllOverdue(any())).thenReturn(List.of(rent));
        when(chargeRepository.existsByTenant_IdAndPeriodLabel(anyString(), anyString())).thenReturn(true);
        when(chargeRepository.save(any(RentCharge.class))).thenAnswer(inv -> inv.getArgument(0));

        scheduler.runDailyJobs();

        verify(chargeRepository, never()).save(org.mockito.ArgumentMatchers.argThat(
                c -> c instanceof RentCharge rc && "LATE_FEE".equals(rc.getChargeType())));
    }

    @Test
    void saveNotification_marksFailedWhenSenderFails() {
        when(notificationSender.send(any(), any(), any(), any(), any()))
                .thenReturn(NotificationSendResult.failed("provider down"));
        when(notificationRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(notificationRepository.existsByCharge_IdAndEventType(any(), anyString())).thenReturn(false);

        RentProperty property = propertyWithLateFee("NONE", 0, 0);
        RentCharge rent = rentCharge(property, 100_000L,
                LocalDate.now(java.time.ZoneId.of("Africa/Kampala")).plusDays(3), 0);
        rent.setId(7L);
        rent.setStatus(RentChargeStatus.UNPAID);
        when(chargeRepository.findDueSoon(any(), any())).thenReturn(List.of(rent));
        when(chargeRepository.findAllOverdue(any())).thenReturn(List.of());

        scheduler.runDailyJobs();

        ArgumentCaptor<com.scanny.entity.RentNotification> cap =
                ArgumentCaptor.forClass(com.scanny.entity.RentNotification.class);
        verify(notificationRepository, org.mockito.Mockito.atLeastOnce()).save(cap.capture());
        com.scanny.entity.RentNotification last = cap.getAllValues().get(cap.getAllValues().size() - 1);
        assertThat(last.getDeliveryStatus()).isEqualTo("FAILED");
        assertThat(last.getSentAt()).isNull();
        assertThat(last.getLastError()).contains("provider down");
    }

    private static RentProperty propertyWithLateFee(String type, long amount, int grace) {
        RentProperty p = new RentProperty();
        p.setId("RP-1");
        p.setName("Demo");
        p.setCurrency("UGX");
        p.setLateFeeType(type);
        p.setLateFeeAmount(amount);
        p.setGracePeriodDays(grace);
        return p;
    }

    private static RentCharge rentCharge(RentProperty property, long amount, LocalDate due, int unitGrace) {
        RentUnit unit = new RentUnit();
        unit.setId("RU-1");
        unit.setUnitNumber("A1");
        unit.setProperty(property);
        unit.setGracePeriodDays(unitGrace);

        RentTenant tenant = new RentTenant();
        tenant.setId("RT-1");
        tenant.setName("Sam");
        tenant.setPhone("+256700000001");
        tenant.setActive(true);
        tenant.setPayToken("tok");
        tenant.setUnit(unit);

        RentCharge charge = new RentCharge();
        charge.setId(1L);
        charge.setTenant(tenant);
        charge.setUnit(unit);
        charge.setAmount(amount);
        charge.setCurrency("UGX");
        charge.setPeriodLabel("2026-11");
        charge.setDueDate(due);
        charge.setStatus(RentChargeStatus.UNPAID);
        charge.setChargeType("RENT");
        return charge;
    }
}
