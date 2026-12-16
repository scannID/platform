package com.scanny.repository;

import com.scanny.entity.PropertyBroadcast;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface PropertyBroadcastRepository extends JpaRepository<PropertyBroadcast, String> {

    /**
     * Find all broadcasts for a property, ordered by created date (newest first).
     */
    List<PropertyBroadcast> findByProperty_IdOrderByCreatedAtDesc(String propertyId);

    /**
     * Find broadcasts pending delivery (scheduled time passed but not yet sent).
     */
    @Query("""
        SELECT pb FROM PropertyBroadcast pb
        WHERE pb.sentAt IS NULL
          AND pb.cancelled = false
          AND (pb.scheduledFor IS NULL OR pb.scheduledFor <= :now)
        ORDER BY pb.scheduledFor ASC NULLS FIRST, pb.createdAt ASC
        """)
    List<PropertyBroadcast> findPendingBroadcasts(@Param("now") Instant now);

    /**
     * Find all sent broadcasts for a property (for analytics).
     */
    @Query("""
        SELECT pb FROM PropertyBroadcast pb
        WHERE pb.property.id = :propertyId
          AND pb.sentAt IS NOT NULL
        ORDER BY pb.sentAt DESC
        """)
    List<PropertyBroadcast> findSentByProperty(@Param("propertyId") String propertyId);

    /**
     * Count broadcasts by status for a property.
     */
    @Query("""
        SELECT
            COUNT(CASE WHEN pb.sentAt IS NOT NULL THEN 1 END) as sent,
            COUNT(CASE WHEN pb.sentAt IS NULL AND pb.scheduledFor IS NOT NULL AND pb.scheduledFor > :now THEN 1 END) as scheduled,
            COUNT(CASE WHEN pb.sentAt IS NULL AND (pb.scheduledFor IS NULL OR pb.scheduledFor <= :now) AND pb.cancelled = false THEN 1 END) as draft
        FROM PropertyBroadcast pb
        WHERE pb.property.id = :propertyId
        """)
    Object[] countByStatus(@Param("propertyId") String propertyId, @Param("now") Instant now);

    /** True when an automatic reminder was already created for this charge. */
    boolean existsBySourceChargeId(Long sourceChargeId);

    /** Automatic reminders for a property created since the given instant (newest first). */
    List<PropertyBroadcast> findByProperty_IdAndSourceChargeIdIsNotNullAndCreatedAtAfterOrderByCreatedAtDesc(
            String propertyId, Instant since);
}
