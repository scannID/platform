package com.scanny.repository;

import com.scanny.entity.RentDepositLedgerEntry;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface RentDepositLedgerRepository extends JpaRepository<RentDepositLedgerEntry, String> {

    List<RentDepositLedgerEntry> findByUnitIdOrderByCreatedAtDesc(String unitId);

    /** Deposit currently held for a unit: RECEIVED minus DEDUCTION and REFUND. */
    @Query("""
        SELECT COALESCE(SUM(CASE WHEN e.entryType = 'RECEIVED' THEN e.amount ELSE -e.amount END), 0)
        FROM RentDepositLedgerEntry e
        WHERE e.unitId = :unitId
        """)
    long sumHeldByUnitId(@Param("unitId") String unitId);

    /** Deposits currently held across a set of properties. */
    @Query("""
        SELECT COALESCE(SUM(CASE WHEN e.entryType = 'RECEIVED' THEN e.amount ELSE -e.amount END), 0)
        FROM RentDepositLedgerEntry e
        WHERE e.propertyId IN :propertyIds
        """)
    long sumHeldByPropertyIds(@Param("propertyIds") Collection<String> propertyIds);

    /** Total security deposit amounts refunded across properties. */
    @Query("""
        SELECT COALESCE(SUM(e.amount), 0)
        FROM RentDepositLedgerEntry e
        WHERE e.propertyId IN :propertyIds
          AND e.entryType = 'REFUND'
        """)
    long sumRefundedByPropertyIds(@Param("propertyIds") Collection<String> propertyIds);

    /** Sum of ledger amounts for one unit filtered by entry type. */
    @Query("""
        SELECT COALESCE(SUM(e.amount), 0)
        FROM RentDepositLedgerEntry e
        WHERE e.unitId = :unitId
          AND e.entryType = :entryType
        """)
    long sumByUnitIdAndEntryType(
            @Param("unitId") String unitId,
            @Param("entryType") String entryType);

    /** Recent refund rows across properties (newest first). */
    List<RentDepositLedgerEntry> findByPropertyIdInAndEntryTypeOrderByCreatedAtDesc(
            Collection<String> propertyIds, String entryType);

    /** Total security deposit amounts received across all properties (all time). */
    @Query("SELECT COALESCE(SUM(e.amount), 0) FROM RentDepositLedgerEntry e WHERE e.entryType = 'RECEIVED'")
    long sumReceivedAllTime();

    /** Total security deposit amounts received in [from, to). */
    @Query("SELECT COALESCE(SUM(e.amount), 0) FROM RentDepositLedgerEntry e WHERE e.entryType = 'RECEIVED' AND e.createdAt >= :from AND e.createdAt < :to")
    long sumReceivedBetween(@Param("from") Instant from, @Param("to") Instant to);

    /** Total management fee snapshotted on RECEIVED deposits (all time). */
    @Query("SELECT COALESCE(SUM(e.managementFeeAmount), 0) FROM RentDepositLedgerEntry e WHERE e.entryType = 'RECEIVED'")
    long sumManagementFeeAllTime();

    /** Total management fee snapshotted on RECEIVED deposits in [from, to). */
    @Query("SELECT COALESCE(SUM(e.managementFeeAmount), 0) FROM RentDepositLedgerEntry e WHERE e.entryType = 'RECEIVED' AND e.createdAt >= :from AND e.createdAt < :to")
    long sumManagementFeeBetween(@Param("from") Instant from, @Param("to") Instant to);

    /** Total Koddly platform cut snapshotted on RECEIVED deposits (all time). */
    @Query("SELECT COALESCE(SUM(e.platformCutAmount), 0) FROM RentDepositLedgerEntry e WHERE e.entryType = 'RECEIVED'")
    long sumPlatformCutAllTime();

    /** Total Koddly platform cut snapshotted on RECEIVED deposits in [from, to). */
    @Query("SELECT COALESCE(SUM(e.platformCutAmount), 0) FROM RentDepositLedgerEntry e WHERE e.entryType = 'RECEIVED' AND e.createdAt >= :from AND e.createdAt < :to")
    long sumPlatformCutBetween(@Param("from") Instant from, @Param("to") Instant to);

    /** Management fee snapshotted on RECEIVED deposits for one property in [from, to). */
    @Query("SELECT COALESCE(SUM(e.managementFeeAmount), 0) FROM RentDepositLedgerEntry e WHERE e.propertyId = :propertyId AND e.entryType = 'RECEIVED' AND e.createdAt >= :from AND e.createdAt < :to")
    long sumManagementFeeByPropertyIdBetween(
            @Param("propertyId") String propertyId,
            @Param("from") Instant from,
            @Param("to") Instant to);

    /** Koddly platform cut snapshotted on RECEIVED deposits for one property in [from, to). */
    @Query("SELECT COALESCE(SUM(e.platformCutAmount), 0) FROM RentDepositLedgerEntry e WHERE e.propertyId = :propertyId AND e.entryType = 'RECEIVED' AND e.createdAt >= :from AND e.createdAt < :to")
    long sumPlatformCutByPropertyIdBetween(
            @Param("propertyId") String propertyId,
            @Param("from") Instant from,
            @Param("to") Instant to);

    /** Per-property RECEIVED deposit totals: [propertyId, amount, managementCut, platformCut]. */
    @Query("""
        SELECT e.propertyId,
               COALESCE(SUM(e.amount), 0),
               COALESCE(SUM(e.managementFeeAmount), 0),
               COALESCE(SUM(e.platformCutAmount), 0)
        FROM RentDepositLedgerEntry e
        WHERE e.entryType = 'RECEIVED'
        GROUP BY e.propertyId
        """)
    List<Object[]> sumReceivedPerProperty();
}
