package com.scanny.repository;

import com.scanny.entity.PropertyBroadcastReceipt;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface PropertyBroadcastReceiptRepository extends JpaRepository<PropertyBroadcastReceipt, String> {

    /**
     * Find all receipts for a broadcast (for read tracking).
     */
    List<PropertyBroadcastReceipt> findByBroadcast_IdOrderBySentAtDesc(String broadcastId);

    /**
     * Find all broadcasts received by a tenant (for tenant's inbox).
     */
    @Query("""
        SELECT pbr FROM PropertyBroadcastReceipt pbr
        JOIN FETCH pbr.broadcast pb
        JOIN FETCH pb.property
        WHERE pbr.tenant.id = :tenantId
        ORDER BY pbr.sentAt DESC
        """)
    List<PropertyBroadcastReceipt> findByTenantIdOrderBySentAtDesc(@Param("tenantId") String tenantId);

    /**
     * Broadcasts still shown in a tenant inbox (vanish only once dismissed;
     * being seen does not remove them).
     */
    @Query("""
        SELECT pbr FROM PropertyBroadcastReceipt pbr
        JOIN FETCH pbr.broadcast pb
        JOIN FETCH pb.property
        WHERE pbr.tenant.id = :tenantId
          AND pbr.dismissedAt IS NULL
        ORDER BY pbr.sentAt DESC
        """)
    List<PropertyBroadcastReceipt> findUnreadByTenantIdOrderBySentAtDesc(@Param("tenantId") String tenantId);

    /**
     * Count broadcasts still in the tenant's inbox (not yet dismissed).
     */
    @Query("""
        SELECT COUNT(pbr)
        FROM PropertyBroadcastReceipt pbr
        WHERE pbr.tenant.id = :tenantId
          AND pbr.dismissedAt IS NULL
        """)
    int countUnreadByTenant(@Param("tenantId") String tenantId);

    /**
     * Check if a receipt already exists for broadcast + tenant.
     */
    Optional<PropertyBroadcastReceipt> findByBroadcast_IdAndTenant_Id(String broadcastId, String tenantId);

    /** Look up the receipt for a WhatsApp message id (status webhooks). */
    Optional<PropertyBroadcastReceipt> findByWhatsappMessageId(String whatsappMessageId);

    /**
     * Mark a broadcast as read for a tenant.
     */
    @org.springframework.data.jpa.repository.Modifying
    @Query("""
        UPDATE PropertyBroadcastReceipt pbr
        SET pbr.readAt = instant()
        WHERE pbr.id = :receiptId
          AND pbr.readAt IS NULL
        """)
    void markAsRead(@Param("receiptId") String receiptId);
}
