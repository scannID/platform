package com.scanny.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.scanny.entity.RentLease;
import com.scanny.entity.RentProperty;
import com.scanny.entity.RentTenant;
import com.scanny.entity.RentUnit;
import com.scanny.model.enums.RentLeaseStatus;
import com.scanny.repository.RentLeaseReminderRepository;
import com.scanny.repository.RentLeaseRepository;
import com.scanny.rent.notification.NotificationSendResult;
import com.scanny.rent.notification.NotificationSender;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class LeaseReminderServiceTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 5);

    private RentLeaseRepository leases;
    private RentLeaseReminderRepository reminders;
    private NotificationSender sender;
    private LeaseReminderService service;

    @BeforeEach
    void setUp() {
        leases = mock(RentLeaseRepository.class);
        reminders = mock(RentLeaseReminderRepository.class);
        sender = mock(NotificationSender.class);
        when(sender.send(anyString(), anyString(), anyString(), anyString(), anyString()))
                .thenReturn(NotificationSendResult.sent());
        when(reminders.save(any())).thenAnswer(inv -> inv.getArgument(0));
        service = new LeaseReminderService(leases, reminders, sender);
        ReflectionTestUtils.setField(service, "customerUrl", "https://koddly.test");
        ReflectionTestUtils.setField(service, "channelsConfig", "SMS,WHATSAPP");
    }

    private RentLease leaseEndingIn(int days) {
        RentProperty prop = new RentProperty();
        prop.setName("Ops Court");
        RentUnit unit = new RentUnit();
        unit.setUnitNumber("1A");
        unit.setProperty(prop);
        RentTenant tenant = new RentTenant();
        tenant.setPhone("+256761439068");
        tenant.setActive(true);
        tenant.setPayToken("TOKEN");
        RentLease lease = new RentLease();
        lease.setId("RL-" + days);
        lease.setTenant(tenant);
        lease.setUnit(unit);
        lease.setStatus(RentLeaseStatus.ACTIVE);
        lease.setLeaseEnd(TODAY.plusDays(days));
        return lease;
    }

    @Test
    void remindsOnlyOnTheConfiguredDaysBeforeLeaseEnd() {
        when(leases.findByStatus(RentLeaseStatus.ACTIVE)).thenReturn(List.of(
                leaseEndingIn(30), leaseEndingIn(14), leaseEndingIn(7), leaseEndingIn(1),
                leaseEndingIn(20), leaseEndingIn(0), leaseEndingIn(90)));

        int created = service.queueLeaseEndReminders(TODAY);

        // 4 matching leases x 2 channels (SMS + WhatsApp)
        assertEquals(8, created);
        verify(sender, org.mockito.Mockito.times(8)).send(anyString(), eq("+256761439068"), anyString(), anyString(), anyString());
    }

    @Test
    void doesNotQueueTheSameReminderTwice() {
        when(leases.findByStatus(RentLeaseStatus.ACTIVE)).thenReturn(List.of(leaseEndingIn(7)));
        when(reminders.existsByLease_IdAndEventTypeAndChannel("RL-7", "LEASE_END_7D", "SMS")).thenReturn(true);

        int created = service.queueLeaseEndReminders(TODAY);

        assertEquals(1, created); // only WHATSAPP is new
        verify(sender, never()).send(eq("SMS"), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void channelSettingControlsWhichChannelsAreUsed() {
        when(leases.findByStatus(RentLeaseStatus.ACTIVE)).thenReturn(List.of(leaseEndingIn(1)));

        ReflectionTestUtils.setField(service, "channelsConfig", "WHATSAPP");
        assertEquals(1, service.queueLeaseEndReminders(TODAY));
        verify(sender).send(eq("WHATSAPP"), anyString(), anyString(), anyString(), anyString());

        ReflectionTestUtils.setField(service, "channelsConfig", "NONE");
        assertEquals(0, service.queueLeaseEndReminders(TODAY));
    }

    @Test
    void skipsTenantsWithoutAPhoneNumber() {
        RentLease lease = leaseEndingIn(7);
        lease.getTenant().setPhone("  ");
        when(leases.findByStatus(RentLeaseStatus.ACTIVE)).thenReturn(List.of(lease));

        assertEquals(0, service.queueLeaseEndReminders(TODAY));
        verify(sender, never()).send(any(), any(), any(), any(), any());
    }

    @Test
    void noticeMessageGoesToTheTenantOnEveryChannel() {
        RentLease lease = leaseEndingIn(60);
        lease.setNoticeEffectiveDate(TODAY.plusDays(30));
        lease.setNoticeReason("Unit needed for renovation");

        service.queueNoticeGiven(lease);

        verify(sender).send(eq("SMS"), eq("+256761439068"), anyString(), org.mockito.ArgumentMatchers.contains("Notice to vacate"), anyString());
        verify(sender).send(eq("WHATSAPP"), eq("+256761439068"), anyString(), org.mockito.ArgumentMatchers.contains("Unit needed for renovation"), anyString());
    }
}
