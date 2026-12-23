package com.scanny.repository;

import com.scanny.entity.CatalogItem;
import java.util.Collection;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CatalogItemRepository extends JpaRepository<CatalogItem, String> {

    @Query("""
            SELECT c from CatalogItem c
            WHERE c.business.id = :businessId
              AND (:category IS NULL OR c.category = :category)
              AND (:available IS NULL OR c.available = :available)
              AND (
                :lodging IS NULL
                OR (:lodging = TRUE AND c.itemKind IN (com.scanny.model.enums.ItemKind.ROOM, com.scanny.model.enums.ItemKind.SUITE))
                OR (:lodging = FALSE AND (c.itemKind IS NULL OR c.itemKind = com.scanny.model.enums.ItemKind.FOOD))
              )
              AND (
                :vacantOnly IS NULL OR :vacantOnly = FALSE
                OR c.roomStatus = com.scanny.model.enums.RoomStatus.VACANT
              )
              AND (
                :search IS NULL OR :search = ''
                OR LOWER(c.name) LIKE LOWER(CONCAT('%', :search, '%'))
                OR LOWER(c.category) LIKE LOWER(CONCAT('%', :search, '%'))
                OR LOWER(c.description) LIKE LOWER(CONCAT('%', :search, '%'))
              )
            """)
    Page<CatalogItem> searchByBusiness(
            @Param("businessId") String businessId,
            @Param("search") String search,
            @Param("category") String category,
            @Param("available") Boolean available,
            @Param("lodging") Boolean lodging,
            @Param("vacantOnly") Boolean vacantOnly,
            Pageable pageable
    );

    @Query("""
            SELECT c FROM CatalogItem c
            WHERE c.business.id = :businessId
              AND c.id IN :ids
            """)
    List<CatalogItem> findByBusinessIdAndIdIn(
            @Param("businessId") String businessId,
            @Param("ids") Collection<String> ids
    );

    List<CatalogItem> findByBusiness_IdAndAvailableTrue(String businessId);

    List<CatalogItem> findByBusiness_IdOrderByNameAsc(String businessId);

    long countByBusiness_IdAndRecipeId(String businessId, String recipeId);

    List<CatalogItem> findByBusiness_IdAndRecipeId(String businessId, String recipeId);

    /**
     * Returns all lodging items (ROOM/SUITE) for a business that are NOT vacant —
     * used to populate the Booked Rooms management tab.
     */
    @Query("""
            SELECT c FROM CatalogItem c
            WHERE c.business.id = :businessId
              AND c.itemKind IN (com.scanny.model.enums.ItemKind.ROOM, com.scanny.model.enums.ItemKind.SUITE)
              AND c.roomStatus <> com.scanny.model.enums.RoomStatus.VACANT
            ORDER BY c.name ASC
            """)
    List<CatalogItem> findNonVacantLodgingByBusinessId(@Param("businessId") String businessId);

    /**
     * Lodging items that still have an active or upcoming stay booking
     * (covers multi-unit rooms that stay VACANT while some units are booked).
     */
    @Query("""
            SELECT c FROM CatalogItem c
            WHERE c.business.id = :businessId
              AND c.itemKind IN (com.scanny.model.enums.ItemKind.ROOM, com.scanny.model.enums.ItemKind.SUITE)
              AND EXISTS (
                SELECT 1 FROM com.scanny.entity.OrderLineItem li
                WHERE li.itemId = c.id
                  AND li.checkInDate IS NOT NULL
                  AND li.checkOutDate IS NOT NULL
                  AND li.checkOutDate > :today
                  AND li.order.status <> :cancelled
                  AND li.order.paymentStatus <> :refunded
              )
            ORDER BY c.name ASC
            """)
    List<CatalogItem> findLodgingWithOpenBookings(
            @Param("businessId") String businessId,
            @Param("today") java.time.LocalDate today,
            @Param("cancelled") com.scanny.model.enums.OrderStatus cancelled,
            @Param("refunded") com.scanny.model.enums.PaymentStatus refunded
    );
}
