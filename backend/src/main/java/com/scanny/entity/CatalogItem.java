package com.scanny.entity;

import com.scanny.model.enums.ItemKind;
import com.scanny.model.enums.RoomStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

@Entity
@Table(name = "catalog_items")
public class CatalogItem {

    @Id
    private String id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "business_id", nullable = false)
    private Business business;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false)
    private String category;

    @Column(nullable = false)
    private int price;

    /** Knock-off percent from list price (0 = no discount). */
    @Column(name = "discount_percent", nullable = false)
    private int discountPercent = 0;

    @Column(nullable = false)
    private String description = "";

    @Column(name = "image_url", columnDefinition = "TEXT")
    private String imageUrl;

    @Column(nullable = false, columnDefinition = "TEXT DEFAULT ''")
    private String details = "";

    @Column(name = "ingredients_json", nullable = false, columnDefinition = "TEXT DEFAULT '[]'")
    private String ingredientsJson = "[]";

    @Column(nullable = false)
    private boolean available = true;

    @Enumerated(EnumType.STRING)
    @Column(name = "item_kind", nullable = false)
    private ItemKind itemKind = ItemKind.FOOD;

    @Column(name = "image_urls", nullable = false, columnDefinition = "TEXT DEFAULT '[]'")
    private String imageUrlsJson = "[]";

    @Column(nullable = false)
    private int capacity = 0;

    @Column(name = "amenities_json", nullable = false, columnDefinition = "TEXT DEFAULT '[]'")
    private String amenitiesJson = "[]";

    @Column(name = "units_available", nullable = false)
    private int unitsAvailable = 0;

    @Column(name = "low_stock_threshold", nullable = false)
    private int lowStockThreshold = 0;

    @Column(name = "track_stock", nullable = false)
    private boolean trackStock = false;

    /**
     * Room lifecycle status — only meaningful when itemKind is ROOM or SUITE.
     * Defaults to VACANT. Use {@link #isLodging()} before reading this field.
     */
    @Enumerated(EnumType.STRING)
    @Column(name = "room_status", nullable = false, columnDefinition = "VARCHAR(32) DEFAULT 'VACANT'")
    private RoomStatus roomStatus = RoomStatus.VACANT;

    /** Optional link to a standalone Recipe in the business's Recipe Library (many-to-one). */
    @Column(name = "recipe_id", length = 64)
    private String recipeId;

    /**
     * Assumed per-portion production cost in UGX when no recipe is linked.
     * For FOOD items, either recipeId or assumedProductionCost (> 0) is required for COGS tracking.
     */
    @Column(name = "assumed_production_cost")
    private Integer assumedProductionCost;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public Business getBusiness() {
        return business;
    }

    public void setBusiness(Business business) {
        this.business = business;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getCategory() {
        return category;
    }

    public void setCategory(String category) {
        this.category = category;
    }

    public int getPrice() {
        return price;
    }

    public void setPrice(int price) {
        this.price = price;
    }

    public int getDiscountPercent() {
        return discountPercent;
    }

    public void setDiscountPercent(int discountPercent) {
        this.discountPercent = discountPercent;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public String getImageUrl() {
        return imageUrl;
    }

    public void setImageUrl(String imageUrl) {
        this.imageUrl = imageUrl;
    }

    public String getDetails() {
        return details;
    }

    public void setDetails(String details) {
        this.details = details;
    }

    public String getIngredientsJson() {
        return ingredientsJson;
    }

    public void setIngredientsJson(String ingredientsJson) {
        this.ingredientsJson = ingredientsJson == null || ingredientsJson.isBlank() ? "[]" : ingredientsJson;
    }

    public boolean isAvailable() {
        return available;
    }

    public void setAvailable(boolean available) {
        this.available = available;
    }

    public ItemKind getItemKind() {
        return itemKind == null ? ItemKind.FOOD : itemKind;
    }

    public void setItemKind(ItemKind itemKind) {
        this.itemKind = itemKind == null ? ItemKind.FOOD : itemKind;
    }

    public String getImageUrlsJson() {
        return imageUrlsJson;
    }

    public void setImageUrlsJson(String imageUrlsJson) {
        this.imageUrlsJson = imageUrlsJson == null || imageUrlsJson.isBlank() ? "[]" : imageUrlsJson;
    }

    public int getCapacity() {
        return capacity;
    }

    public void setCapacity(int capacity) {
        this.capacity = Math.max(0, capacity);
    }

    public String getAmenitiesJson() {
        return amenitiesJson;
    }

    public void setAmenitiesJson(String amenitiesJson) {
        this.amenitiesJson = amenitiesJson == null || amenitiesJson.isBlank() ? "[]" : amenitiesJson;
    }

    public int getUnitsAvailable() {
        return unitsAvailable;
    }

    public void setUnitsAvailable(int unitsAvailable) {
        this.unitsAvailable = Math.max(0, unitsAvailable);
    }

    public int getLowStockThreshold() {
        return lowStockThreshold;
    }

    public void setLowStockThreshold(int lowStockThreshold) {
        this.lowStockThreshold = Math.max(0, lowStockThreshold);
    }

    public boolean isTrackStock() {
        return trackStock;
    }

    public void setTrackStock(boolean trackStock) {
        this.trackStock = trackStock;
    }

    public boolean isLowStock() {
        return trackStock && unitsAvailable <= lowStockThreshold;
    }

    public boolean isLodging() {
        ItemKind kind = getItemKind();
        return kind == ItemKind.ROOM || kind == ItemKind.SUITE;
    }

    public RoomStatus getRoomStatus() {
        return roomStatus == null ? RoomStatus.VACANT : roomStatus;
    }

    public void setRoomStatus(RoomStatus roomStatus) {
        this.roomStatus = roomStatus == null ? RoomStatus.VACANT : roomStatus;
    }

    /** Returns true when this room is available for a new guest booking. */
    public boolean isAvailableForBooking() {
        return isLodging() && getRoomStatus() == RoomStatus.VACANT;
    }

    public String getRecipeId() {
        return recipeId;
    }

    public void setRecipeId(String recipeId) {
        this.recipeId = (recipeId == null || recipeId.isBlank()) ? null : recipeId.trim();
    }

    public Integer getAssumedProductionCost() {
        return assumedProductionCost;
    }

    public void setAssumedProductionCost(Integer assumedProductionCost) {
        this.assumedProductionCost = (assumedProductionCost != null && assumedProductionCost > 0)
                ? assumedProductionCost
                : null;
    }
}
