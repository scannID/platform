package com.scanny.repository;

import com.scanny.entity.RentCharge;
import com.scanny.model.enums.RentChargeStatus;
import jakarta.persistence.LockModeType;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface RentChargeRepository extends JpaRepository<RentCharge, Long> {

    Optional<RentCharge> findByTenant_IdAndPeriodLabel(String tenantId, String periodLabel);

    List<RentCharge> findByTenant_IdOrderByDueDateDesc(String tenantId);

    /** Tenant charges with payments loaded so paid/outstanding can be computed (OSIV off). */
    @Query("""
        SELECT DISTINCT c FROM RentCharge c
        LEFT JOIN FETCH c.payments
        WHERE c.tenant.id = :tenantId
        """)
    List<RentCharge> findByTenantIdWithPayments(@Param("tenantId") String tenantId);

    List<RentCharge> findByUnit_IdOrderByDueDateDesc(String unitId);

    List<RentCharge> findByTenant_IdAndStatus(String tenantId, RentChargeStatus status);

    /** All charges for a property in a given period — used by dashboard period summary. */
    @Query("""
        SELECT c FROM RentCharge c
        JOIN c.unit u
        WHERE u.property.id = :propertyId
          AND c.periodLabel = :periodLabel
        ORDER BY u.unitNumber ASC, c.dueDate ASC
        """)
    List<RentCharge> findByPropertyIdAndPeriodLabel(
            @Param("propertyId") String propertyId,
            @Param("periodLabel") String periodLabel);

    /** Period charges with associations needed for dashboard DTO mapping (OSIV off). */
    @Query("""
        SELECT DISTINCT c FROM RentCharge c
        JOIN FETCH c.unit u
        JOIN FETCH c.tenant
        LEFT JOIN FETCH c.payments
        WHERE u.property.id = :propertyId
          AND c.periodLabel = :periodLabel
        """)
    List<RentCharge> findByPropertyIdAndPeriodLabelForDashboard(
            @Param("propertyId") String propertyId,
            @Param("periodLabel") String periodLabel);

    /** Overdue charges: status UNPAID or PARTIAL, due date in the past — scoped to one property. */
    @Query("""
        SELECT c FROM RentCharge c
        JOIN c.unit u
        WHERE u.property.id = :propertyId
          AND c.status IN ('UNPAID', 'PARTIAL')
          AND c.dueDate < :today
        ORDER BY c.dueDate ASC
        """)
    List<RentCharge> findOverdueByPropertyId(
            @Param("propertyId") String propertyId,
            @Param("today") LocalDate today);

    /** Overdue charges for broadcasts - uses Instant for property timezone support. */
    @Query("""
        SELECT c FROM RentCharge c
        JOIN FETCH c.unit u
        JOIN FETCH c.tenant t
        WHERE u.property.id = :propertyId
          AND c.status IN ('UNPAID', 'PARTIAL', 'OVERDUE')
          AND c.dueDate < :now
        """)
    List<RentCharge> findOverdueChargesByProperty(
            @Param("propertyId") String propertyId,
            @Param("now") java.time.Instant now);

    /** Count of overdue charges for a property — avoids loading full entities just for a count. */
    @Query("""
        SELECT COUNT(c) FROM RentCharge c
        JOIN c.unit u
        WHERE u.property.id = :propertyId
          AND c.status IN ('UNPAID', 'PARTIAL', 'OVERDUE')
          AND c.dueDate < :today
        """)
    long countOverdueByPropertyId(
            @Param("propertyId") String propertyId,
            @Param("today") LocalDate today);

    /** Count of overdue (status = OVERDUE) charges for a property — no date param needed. */
    @Query("""
        SELECT COUNT(c) FROM RentCharge c
        JOIN c.unit u
        WHERE u.property.id = :propertyId
          AND c.status = 'OVERDUE'
        """)
    long countOverdueByPropertyId(@Param("propertyId") String propertyId);

    /** Platform-wide count by status — used by the admin summary. */
    long countByStatus(RentChargeStatus status);

    /** Open charges for property accounting (payments loaded for outstanding calc). */
    @Query("""
        SELECT DISTINCT c FROM RentCharge c
        JOIN FETCH c.unit u
        LEFT JOIN FETCH c.payments
        WHERE u.property.id = :propertyId
          AND c.status IN ('UNPAID', 'PARTIAL', 'OVERDUE')
        """)
    List<RentCharge> findOpenWithPaymentsByPropertyId(@Param("propertyId") String propertyId);

    /**
     * Platform-wide overdue charges — UNPAID or PARTIAL with due date before today.
     * Used by the scheduler to bulk-update status to OVERDUE.
     */
    @Query("""
        SELECT c FROM RentCharge c
        WHERE c.status IN ('UNPAID', 'PARTIAL')
          AND c.dueDate < :today
        """)
    List<RentCharge> findAllOverdue(@Param("today") LocalDate today);

    /**
     * Charges due within the next N days that are still UNPAID or PARTIAL.
     * Used by the reminder scheduler to send upcoming-due reminders.
     */
    @Query("""
        SELECT c FROM RentCharge c
        WHERE c.status IN ('UNPAID', 'PARTIAL')
          AND c.dueDate >= :from
          AND c.dueDate <= :to
        """)
    List<RentCharge> findDueSoon(
            @Param("from") LocalDate from,
            @Param("to") LocalDate to);

    /**
     * All charges for a given period label across all properties.
     * Used by the monthly charge auto-generator.
     */
    @Query("""
        SELECT c FROM RentCharge c
        WHERE c.periodLabel = :periodLabel
        """)
    List<RentCharge> findByPeriodLabel(@Param("periodLabel") String periodLabel);

    /**
     * All active tenant IDs that already have a charge for the given period.
     * Used by the scheduler to skip tenants already charged.
     */
    @Query("""
        SELECT c.tenant.id FROM RentCharge c
        WHERE c.periodLabel = :periodLabel
        """)
    List<String> findTenantIdsWithChargeForPeriod(@Param("periodLabel") String periodLabel);

    boolean existsByTenant_IdAndPeriodLabel(String tenantId, String periodLabel);

    /** All charges for a lease, ordered by due date. */
    List<RentCharge> findByLease_IdOrderByDueDateAsc(String leaseId);

    /** Charge for a specific lease cycle (by period label). */
    Optional<RentCharge> findByLease_IdAndPeriodLabel(String leaseId, String periodLabel);

    /**
     * Charges in the given statuses across a set of properties, with everything the
     * reports / collections views need pre-fetched (OSIV is off).
     */
    @Query("""
        SELECT DISTINCT c FROM RentCharge c
        JOIN FETCH c.unit u
        JOIN FETCH u.property p
        JOIN FETCH c.tenant
        LEFT JOIN FETCH c.payments
        WHERE p.id IN :propertyIds
          AND c.status IN :statuses
        """)
    List<RentCharge> findByPropertyIdsAndStatusIn(
            @Param("propertyIds") java.util.Collection<String> propertyIds,
            @Param("statuses") java.util.Collection<RentChargeStatus> statuses);

    /** All charges for a property whose due date falls in [from, to] — monthly statement. */
    @Query("""
        SELECT DISTINCT c FROM RentCharge c
        JOIN FETCH c.unit u
        JOIN FETCH c.tenant
        LEFT JOIN FETCH c.payments
        WHERE u.property.id = :propertyId
          AND c.dueDate >= :from
          AND c.dueDate <= :to
        ORDER BY c.dueDate ASC
        """)
    List<RentCharge> findByPropertyIdAndDueDateBetween(
            @Param("propertyId") String propertyId,
            @Param("from") LocalDate from,
            @Param("to") LocalDate to);

    /**
     * Charges across properties for a set of period labels, with payments loaded
     * so paid/outstanding can be aggregated without N+1 (OSIV off).
     */
    @Query("""
        SELECT DISTINCT c FROM RentCharge c
        JOIN FETCH c.unit u
        LEFT JOIN FETCH c.payments
        WHERE u.property.id IN :propertyIds
          AND c.periodLabel IN :periodLabels
        """)
    List<RentCharge> findByPropertyIdsAndPeriodLabelsWithPayments(
            @Param("propertyIds") java.util.Collection<String> propertyIds,
            @Param("periodLabels") java.util.Collection<String> periodLabels);

    /** Charge with unit → property, tenant and payments loaded. */
    @Query("""
        SELECT DISTINCT c FROM RentCharge c
        JOIN FETCH c.unit u
        JOIN FETCH u.property
        JOIN FETCH c.tenant
        LEFT JOIN FETCH c.payments
        WHERE c.id = :id
        """)
    Optional<RentCharge> findByIdWithDetails(@Param("id") Long id);

    /** Lock charge row so concurrent initiates cannot over-reserve the balance. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT c FROM RentCharge c WHERE c.id = :id")
    Optional<RentCharge> findByIdForUpdate(@Param("id") Long id);

    /**
     * Open charges whose due date has passed (but not older than {@code since}), with everything the
     * automatic overdue notifier needs already loaded.
     */
    @Query("""
        SELECT DISTINCT c FROM RentCharge c
        JOIN FETCH c.unit u
        JOIN FETCH u.property
        JOIN FETCH c.tenant t
        LEFT JOIN FETCH c.payments
        WHERE c.status IN ('UNPAID', 'PARTIAL', 'OVERDUE')
          AND c.dueDate <= :today
          AND c.dueDate >= :since
          AND t.active = true
        ORDER BY c.dueDate ASC
        """)
    List<RentCharge> findPastDueForAutoNotify(
            @Param("today") LocalDate today,
            @Param("since") LocalDate since);
}
