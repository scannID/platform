package com.scanny.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;

/**
 * Standalone recipe in a business's Recipe Library.
 * Can be linked to one or more FOOD catalog items (many-to-one) to drive
 * inventory consumption and exact COGS on paid orders.
 */
@Entity
@Table(name = "recipes")
public class Recipe {

    @Id
    private String id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "business_id", nullable = false)
    private Business business;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false, columnDefinition = "TEXT DEFAULT ''")
    private String description = "";

    /** How many sellable portions (or output stock units for a sub-recipe) one batch produces (default 1). */
    @Column(name = "yield_portions", nullable = false, precision = 10, scale = 2)
    private BigDecimal yieldPortions = BigDecimal.ONE;

    /** Optional output ingredient ID when this recipe is a sub-recipe / prep batch (e.g. house sauce, dough). */
    @Column(name = "output_ingredient_id", length = 64)
    private String outputIngredientId;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at")
    private Instant updatedAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public Business getBusiness() { return business; }
    public void setBusiness(Business business) { this.business = business; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description == null ? "" : description; }

    public BigDecimal getYieldPortions() {
        return yieldPortions == null || yieldPortions.compareTo(BigDecimal.ZERO) <= 0
                ? BigDecimal.ONE
                : yieldPortions;
    }
    public void setYieldPortions(BigDecimal yieldPortions) {
        this.yieldPortions = (yieldPortions == null || yieldPortions.compareTo(BigDecimal.ZERO) <= 0)
                ? BigDecimal.ONE
                : yieldPortions;
    }

    public String getOutputIngredientId() { return outputIngredientId; }
    public void setOutputIngredientId(String outputIngredientId) {
        this.outputIngredientId = (outputIngredientId != null && !outputIngredientId.isBlank())
                ? outputIngredientId.trim()
                : null;
    }

    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
