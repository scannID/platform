package com.scanny.dto;

import com.scanny.entity.Ingredient;
import com.scanny.entity.RecipeLine;
import com.scanny.entity.StockMovement;
import com.scanny.model.enums.StockMovementType;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public final class InventoryDtos {

    private InventoryDtos() {}

    public record IngredientResponse(
            String id,
            String name,
            String unit,
            String category,
            java.math.BigDecimal qtyOnHand,
            int avgUnitCost,
            java.math.BigDecimal lowStockThreshold,
            java.math.BigDecimal parLevel,
            java.math.BigDecimal reorderQty,
            String supplierId,
            String sku,
            boolean active,
            boolean lowStock,
            boolean needsReorder,
            int stockValue,
            Instant createdAt,
            Instant updatedAt
    ) {
        public static IngredientResponse from(Ingredient ingredient) {
            return new IngredientResponse(
                    ingredient.getId(),
                    ingredient.getName(),
                    ingredient.getUnit(),
                    ingredient.getCategory(),
                    ingredient.getQtyOnHand(),
                    ingredient.getAvgUnitCost(),
                    ingredient.getLowStockThreshold(),
                    ingredient.getParLevel(),
                    ingredient.getReorderQty(),
                    ingredient.getSupplierId(),
                    ingredient.getSku(),
                    ingredient.isActive(),
                    ingredient.isLowStock(),
                    ingredient.needsReorder(),
                    ingredient.stockValue(),
                    ingredient.getCreatedAt(),
                    ingredient.getUpdatedAt()
            );
        }
    }

    public record CreateIngredientRequest(
            @NotBlank @Size(max = 255) String name,
            @NotBlank @Size(max = 16) String unit,
            @Size(max = 64) String category,
            @Min(0) Integer avgUnitCost,
            BigDecimal qtyOnHand,
            BigDecimal lowStockThreshold,
            /** Target on-hand level (optional). */
            BigDecimal parLevel,
            /** Suggested order qty when low (optional). */
            BigDecimal reorderQty,
            @Size(max = 64) String sku
    ) {}

    public record UpdateIngredientRequest(
            @Size(max = 255) String name,
            @Size(max = 16) String unit,
            @Size(max = 64) String category,
            @Min(0) Integer avgUnitCost,
            BigDecimal lowStockThreshold,
            BigDecimal parLevel,
            BigDecimal reorderQty,
            @Size(max = 64) String sku,
            Boolean active
    ) {}

    public record ReceiveStockRequest(
            @NotNull @DecimalMin(value = "0.0001") BigDecimal qty,
            @NotNull @Min(0) Integer unitCost,
            @Size(max = 128) String supplierRef,
            @Size(max = 128) String poNumber,
            @Size(max = 500) String note
    ) {}

    public record AdjustStockRequest(
            @NotNull BigDecimal qtyDelta,
            @Size(max = 500) String note
    ) {}

    public record StocktakeLineRequest(
            @NotBlank String ingredientId,
            @NotNull @DecimalMin(value = "0.0") BigDecimal countedQty
    ) {}

    public record StocktakeRequest(
            @Size(max = 500) String note,
            @NotNull @Valid List<StocktakeLineRequest> lines
    ) {}

    public record StocktakeLineResult(
            String ingredientId,
            String ingredientName,
            String unit,
            BigDecimal expectedQty,
            BigDecimal countedQty,
            BigDecimal delta,
            int varianceCost
    ) {}

    public record StocktakeResponse(
            int adjustedCount,
            int unchangedCount,
            int totalVarianceCost,
            List<StocktakeLineResult> lines
    ) {}

    public record WasteStockRequest(
            @NotNull @DecimalMin(value = "0.0001") BigDecimal qty,
            @Size(max = 500) String note
    ) {}

    public record TransferStockRequest(
            @NotBlank String toBusinessId,
            @NotNull @DecimalMin(value = "0.0001") BigDecimal qty,
            @Size(max = 500) String note
    ) {}

    public record TransferStockResponse(
            String transferGroupId,
            IngredientResponse fromIngredient,
            IngredientResponse toIngredient,
            String fromBusinessId,
            String toBusinessId,
            String fromBranchLabel,
            String toBranchLabel,
            BigDecimal qty
    ) {}

    public record RecipeLineRequest(
            @NotBlank String ingredientId,
            @NotNull @DecimalMin(value = "0.0001") BigDecimal qtyPerSale,
            /** Optional unit override — may differ from stock unit when a conversion exists/is supplied. */
            @Size(max = 16) String lineUnit,
            /**
             * When recipe unit ≠ stock unit: how many {@code lineUnit} equal 1 stock unit.
             * Example: matooke stocked as bunch, recipe uses pcs → 25 means 1 bunch = 25 pcs.
             * Upserts a business-specific conversion before validating the line.
             */
            @DecimalMin(value = "0.0001") BigDecimal lineUnitsPerStockUnit
    ) {}

    public record UnitConversionResponse(
            String fromUnit,
            String toUnit,
            BigDecimal factor,
            boolean businessSpecific
    ) {}

    public record SetRecipeRequest(
            @NotNull @Valid List<RecipeLineRequest> lines
    ) {}

    public record CreateRecipeRequest(
            @NotBlank @Size(max = 255) String name,
            @Size(max = 2000) String description,
            @DecimalMin(value = "0.01") BigDecimal yieldPortions,
            @Size(max = 64) String outputIngredientId,
            @NotNull @Valid List<RecipeLineRequest> lines
    ) {}

    public record UpdateRecipeRequest(
            @Size(max = 255) String name,
            @Size(max = 2000) String description,
            @DecimalMin(value = "0.01") BigDecimal yieldPortions,
            @Size(max = 64) String outputIngredientId,
            Boolean active,
            @Valid List<RecipeLineRequest> lines
    ) {}

    public record StandaloneRecipeResponse(
            String id,
            String name,
            String description,
            BigDecimal yieldPortions,
            String outputIngredientId,
            String outputIngredientName,
            String outputIngredientUnit,
            boolean active,
            int estimatedCost,
            int costPerPortion,
            long linkedItemCount,
            Instant createdAt,
            Instant updatedAt,
            List<RecipeLineResponse> lines
    ) {}

    public record ProducePrepBatchRequest(
            @NotNull @DecimalMin(value = "0.01") BigDecimal batches,
            java.time.LocalDate expiryDate,
            @Size(max = 500) String note
    ) {}

    public record ProducePrepBatchResponse(
            String recipeId,
            String recipeName,
            String outputIngredientId,
            String outputIngredientName,
            String outputUnit,
            BigDecimal batches,
            BigDecimal producedQty,
            int totalCost,
            int unitCost,
            BigDecimal newQtyOnHand
    ) {}

    public record RecipeLineResponse(
            Long id,
            String ingredientId,
            String ingredientName,
            String unit,
            String lineUnit,
            BigDecimal qtyPerSale,
            int avgUnitCost,
            int estimatedCost,
            int recipeVersion,
            java.time.Instant effectiveFrom
    ) {
        public static RecipeLineResponse from(RecipeLine line) {
            Ingredient ingredient = line.getIngredient();
            BigDecimal qty = line.getQtyPerSale();
            String effectiveLineUnit = line.effectiveUnit();
            // cost in ingredient unit
            int estimated = qty
                .multiply(BigDecimal.valueOf(ingredient.getAvgUnitCost()))
                .setScale(0, java.math.RoundingMode.HALF_UP)
                .intValue();
            return new RecipeLineResponse(
                    line.getId(),
                    ingredient.getId(),
                    ingredient.getName(),
                    ingredient.getUnit(),
                    effectiveLineUnit,
                    qty,
                    ingredient.getAvgUnitCost(),
                    estimated,
                    line.getRecipeVersion(),
                    line.getEffectiveFrom()
            );
        }
    }

    public record RecipeResponse(
            String catalogItemId,
            String catalogItemName,
            int sellPrice,
            int estimatedCost,
            Integer marginPercent,
            List<RecipeLineResponse> lines
    ) {}

    public record StockMovementResponse(
            Long id,
            String ingredientId,
            String ingredientName,
            StockMovementType movementType,
            BigDecimal qtyDelta,
            int unitCost,
            String orderId,
            String transferGroupId,
            String relatedBusinessId,
            String relatedIngredientId,
            String supplierRef,
            String poNumber,
            String note,
            String actor,
            Instant createdAt
    ) {
        public static StockMovementResponse from(StockMovement movement) {
            return new StockMovementResponse(
                    movement.getId(),
                    movement.getIngredient().getId(),
                    movement.getIngredient().getName(),
                    movement.getMovementType(),
                    movement.getQtyDelta(),
                    movement.getUnitCost(),
                    movement.getOrderId(),
                    movement.getTransferGroupId(),
                    movement.getRelatedBusinessId(),
                    movement.getRelatedIngredientId(),
                    movement.getSupplierRef(),
                    movement.getPoNumber(),
                    movement.getNote(),
                    movement.getActor(),
                    movement.getCreatedAt()
            );
        }
    }

    public record InventorySummaryResponse(
            int ingredientCount,
            int lowStockCount,
            int stockValueTotal,
            List<IngredientResponse> lowStockItems
    ) {}

    public record UpdateParLevelRequest(
            java.math.BigDecimal parLevel,
            java.math.BigDecimal reorderQty,
            String supplierId
    ) {}

    public record VarianceRow(
            String ingredientId,
            String ingredientName,
            String unit,
            java.math.BigDecimal receivedQty,
            java.math.BigDecimal theoreticalConsumption,
            java.math.BigDecimal actualConsumption,
            java.math.BigDecimal recordedWaste,
            java.math.BigDecimal varianceQty,    // positive = used more than expected
            int varianceCost,                    // UGX
            int avgUnitCost
    ) {}
}
