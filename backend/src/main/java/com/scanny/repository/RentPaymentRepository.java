package com.scanny.repository;

import com.scanny.entity.RentPayment;
import com.scanny.model.enums.RentPaymentStatus;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface RentPaymentRepository extends JpaRepository<RentPayment, Long> {

    Optional<RentPayment> findByTransactionRef(String transactionRef);

    /**
     * Fetches a payment row with a pessimistic write lock (SELECT … FOR UPDATE).
     * Use this in the webhook completion path to prevent double-processing when
     * two concurrent callbacks arrive for the same transaction reference.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM RentPayment p WHERE p.transactionRef = :ref")
    Optional<RentPayment> findByTransactionRefForUpdate(@Param("ref") String ref);

    /**
     * Every payment row settled by one gateway prompt: the primary row (matched by
     * transactionRef) plus any sibling rows that share its group ref. Locked for update.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM RentPayment p WHERE p.transactionRef = :ref OR p.paymentGroupRef = :ref ORDER BY p.id")
    List<RentPayment> findGroupByRefForUpdate(@Param("ref") String ref);

    /** Finds all PENDING payments created before a given instant (for reconciliation). */
    @Query("SELECT p FROM RentPayment p WHERE p.status = 'Pending' AND p.createdAt < :before")
    List<RentPayment> findPendingCreatedBefore(@Param("before") Instant before);

    List<RentPayment> findByCharge_IdOrderByCreatedAtDesc(Long chargeId);

    List<RentPayment> findByCharge_IdAndStatus(Long chargeId, RentPaymentStatus status);

    /** All Completed + Pending payments for a tenant across all charges, newest first. */
    @Query("""
        SELECT p FROM RentPayment p
        JOIN FETCH p.charge c
        WHERE c.tenant.id = :tenantId
          AND p.status IN ('Completed', 'Pending')
        ORDER BY COALESCE(p.paidAt, p.createdAt) DESC
        """)
    List<RentPayment> findRecentByTenantId(
            @Param("tenantId") String tenantId,
            org.springframework.data.domain.Pageable pageable);

    /** Recent payments for a property — used by the dashboard recent-activity feed. */
    @Query("""
        SELECT p FROM RentPayment p
        JOIN p.charge c
        JOIN c.unit u
        WHERE u.property.id = :propertyId
          AND p.status = 'Completed'
        ORDER BY p.paidAt DESC
        """)
    List<RentPayment> findRecentCompletedByPropertyId(
            @Param("propertyId") String propertyId,
            org.springframework.data.domain.Pageable pageable);

    /** Total collected for a property in a period. */
    @Query("""
        SELECT COALESCE(SUM(p.amount), 0)
        FROM RentPayment p
        JOIN p.charge c
        JOIN c.unit u
        WHERE u.property.id = :propertyId
          AND c.periodLabel = :periodLabel
          AND p.status = 'Completed'
        """)
    long sumCollectedByPropertyIdAndPeriod(
            @Param("propertyId") String propertyId,
            @Param("periodLabel") String periodLabel);

    /** Completed payments received in [from, to) across a set of properties. */
    @Query("""
        SELECT COALESCE(SUM(p.amount), 0)
        FROM RentPayment p
        JOIN p.charge c
        JOIN c.unit u
        WHERE u.property.id IN :propertyIds
          AND p.status = com.scanny.model.enums.RentPaymentStatus.Completed
          AND p.paidAt >= :from
          AND p.paidAt < :to
        """)
    long sumCollectedByPropertyIdsBetween(
            @Param("propertyIds") java.util.Collection<String> propertyIds,
            @Param("from") Instant from,
            @Param("to") Instant to);

    /** Completed payments in [from, to) for bucketing by paidAt calendar month. */
    @Query("""
        SELECT p FROM RentPayment p
        JOIN FETCH p.charge c
        JOIN FETCH c.unit u
        WHERE u.property.id IN :propertyIds
          AND p.status = com.scanny.model.enums.RentPaymentStatus.Completed
          AND p.paidAt IS NOT NULL
          AND p.paidAt >= :from
          AND p.paidAt < :to
        """)
    List<RentPayment> findCompletedByPropertyIdsAndPaidAtBetween(
            @Param("propertyIds") java.util.Collection<String> propertyIds,
            @Param("from") Instant from,
            @Param("to") Instant to);

    /** All completed payments for currently active tenants (assignment + later rent). */
    @Query("""
        SELECT COALESCE(SUM(p.amount), 0)
        FROM RentPayment p
        JOIN p.charge c
        JOIN c.tenant t
        JOIN c.unit u
        WHERE u.property.id IN :propertyIds
          AND t.active = true
          AND p.status = com.scanny.model.enums.RentPaymentStatus.Completed
        """)
    long sumCollectedForActiveTenantsByPropertyIds(
            @Param("propertyIds") java.util.Collection<String> propertyIds);

    /** Completed payments for a property received in [from, to) — monthly statement. */
    @Query("""
        SELECT p FROM RentPayment p
        JOIN FETCH p.charge c
        JOIN FETCH c.unit u
        JOIN FETCH c.tenant
        WHERE u.property.id = :propertyId
          AND p.status = com.scanny.model.enums.RentPaymentStatus.Completed
          AND p.paidAt >= :from
          AND p.paidAt < :to
        ORDER BY p.paidAt ASC
        """)
    List<RentPayment> findCompletedByPropertyIdAndPaidAtBetween(
            @Param("propertyId") String propertyId,
            @Param("from") Instant from,
            @Param("to") Instant to);

    /** Platform-wide total rent collected across ALL properties for a given period. */
    @Query("""
        SELECT COALESCE(SUM(p.amount), 0)
        FROM RentPayment p
        JOIN p.charge c
        WHERE c.periodLabel = :periodLabel
          AND p.status = 'Completed'
        """)
    long sumCollectedAllPropertiesForPeriod(@Param("periodLabel") String periodLabel);

    /**
     * Platform-wide cash collected in [from, to) by paidAt.
     * Matches property-dashboard "Collected" (prepaid N months count when money arrived).
     */
    @Query("""
        SELECT COALESCE(SUM(p.amount), 0)
        FROM RentPayment p
        WHERE p.status = com.scanny.model.enums.RentPaymentStatus.Completed
          AND p.paidAt IS NOT NULL
          AND p.paidAt >= :from
          AND p.paidAt < :to
        """)
    long sumCollectedBetween(@Param("from") Instant from, @Param("to") Instant to);

    /** Platform-wide total rent collected all time. */
    @Query("SELECT COALESCE(SUM(p.amount), 0) FROM RentPayment p WHERE p.status = 'Completed'")
    long sumCollectedAllTime();

    /** Platform-wide total Koddly platform cut deducted from management fees (all time). */
    @Query("SELECT COALESCE(SUM(p.platformCutAmount), 0) FROM RentPayment p WHERE p.status = 'Completed'")
    long sumPlatformCutAllTime();

    /** Platform-wide total Koddly platform cut in [from, to) by paidAt. */
    @Query("""
        SELECT COALESCE(SUM(p.platformCutAmount), 0)
        FROM RentPayment p
        WHERE p.status = com.scanny.model.enums.RentPaymentStatus.Completed
          AND p.paidAt IS NOT NULL
          AND p.paidAt >= :from
          AND p.paidAt < :to
        """)
    long sumPlatformCutBetween(@Param("from") Instant from, @Param("to") Instant to);

    /** Platform-wide total management cuts (all time). */
    @Query("SELECT COALESCE(SUM(p.managementFeeAmount), 0) FROM RentPayment p WHERE p.status = 'Completed'")
    long sumManagementFeeAllTime();

    /** Platform-wide total management cuts in [from, to) by paidAt. */
    @Query("""
        SELECT COALESCE(SUM(p.managementFeeAmount), 0)
        FROM RentPayment p
        WHERE p.status = com.scanny.model.enums.RentPaymentStatus.Completed
          AND p.paidAt IS NOT NULL
          AND p.paidAt >= :from
          AND p.paidAt < :to
        """)
    long sumManagementFeeBetween(@Param("from") Instant from, @Param("to") Instant to);

    /** Count of completed rent payments. */
    long countByStatus(RentPaymentStatus status);

    /** Per-property revenue summary for the accounting view (with management & Koddly cuts). */
    @Query("""
        SELECT u.property.id, u.property.name,
               COALESCE(SUM(p.amount), 0),
               COALESCE(SUM(p.managementFeeAmount), 0),
               COALESCE(SUM(p.platformCutAmount), 0),
               u.property.managementFeePercent,
               COALESCE(a.commissionPercent, 0)
        FROM RentPayment p
        JOIN p.charge c
        JOIN c.unit u
        LEFT JOIN u.property.ownerAccount a
        WHERE p.status = 'Completed'
        GROUP BY u.property.id, u.property.name, u.property.managementFeePercent, a.commissionPercent
        ORDER BY SUM(p.amount) DESC
        """)
    List<Object[]> sumCollectedPerProperty();

    /** Cash collected per property in [from, to) by paidAt. */
    @Query("""
        SELECT u.property.id, COALESCE(SUM(p.amount), 0)
        FROM RentPayment p
        JOIN p.charge c
        JOIN c.unit u
        WHERE u.property.id IN :propertyIds
          AND p.status = com.scanny.model.enums.RentPaymentStatus.Completed
          AND p.paidAt IS NOT NULL
          AND p.paidAt >= :from
          AND p.paidAt < :to
        GROUP BY u.property.id
        """)
    List<Object[]> sumCollectedGroupedByPropertyIdsBetween(
            @Param("propertyIds") java.util.Collection<String> propertyIds,
            @Param("from") Instant from,
            @Param("to") Instant to);

    /** Completed rent payment timestamps for admin analytics series. */
    @Query("""
        SELECT p.paidAt FROM RentPayment p
        WHERE p.status = com.scanny.model.enums.RentPaymentStatus.Completed
          AND p.paidAt IS NOT NULL
          AND p.paidAt >= :cutoff
        """)
    List<Instant> findCompletedPaidAtsAfter(@Param("cutoff") Instant cutoff);
}
