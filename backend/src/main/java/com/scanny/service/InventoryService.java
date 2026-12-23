package com.scanny.service;

import com.scanny.dto.InventoryDtos;
import com.scanny.entity.Business;
import com.scanny.entity.CatalogItem;
import com.scanny.entity.Ingredient;
import com.scanny.entity.Order;
import com.scanny.entity.OrderLineItem;
import com.scanny.entity.Recipe;
import com.scanny.entity.RecipeLine;
import com.scanny.entity.StockMovement;
import com.scanny.exception.ApiException;
import com.scanny.model.enums.ItemKind;
import com.scanny.model.enums.StockMovementType;
import com.scanny.repository.BusinessRepository;
import com.scanny.repository.CatalogItemRepository;
import com.scanny.repository.IngredientRepository;
import com.scanny.repository.RecipeLineRepository;
import com.scanny.repository.RecipeRepository;
import com.scanny.repository.StockMovementRepository;
import com.scanny.security.MerchantAccessService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class InventoryService {

    /** Food & drink stock units — keep codes ≤ 16 chars (ingredients.unit). */
    private static final Set<String> UNITS = Set.of(
            // Weight
            "kg", "g",
            // Volume
            "L", "ml", "cl", "tbsp", "tsp",
            // Count / pack
            "pcs", "portion", "bottle", "can", "crate", "pack", "case",
            "dozen", "bag", "bunch", "scoop", "shot", "glass", "cup"
    );

    private final IngredientRepository ingredientRepository;
    private final RecipeRepository recipeRepository;
    private final RecipeLineRepository recipeLineRepository;
    private final StockMovementRepository stockMovementRepository;
    private final CatalogItemRepository catalogItemRepository;
    private final BusinessRepository businessRepository;
    private final MerchantAccessService merchantAccessService;
    private final OutboxService outboxService;
    private final UnitConversionService unitConversionService;
    private final com.scanny.repository.IngredientBatchRepository ingredientBatchRepository;

    public InventoryService(
            IngredientRepository ingredientRepository,
            RecipeRepository recipeRepository,
            RecipeLineRepository recipeLineRepository,
            StockMovementRepository stockMovementRepository,
            CatalogItemRepository catalogItemRepository,
            BusinessRepository businessRepository,
            MerchantAccessService merchantAccessService,
            OutboxService outboxService,
            UnitConversionService unitConversionService,
            com.scanny.repository.IngredientBatchRepository ingredientBatchRepository
    ) {
        this.ingredientRepository = ingredientRepository;
        this.recipeRepository = recipeRepository;
        this.recipeLineRepository = recipeLineRepository;
        this.stockMovementRepository = stockMovementRepository;
        this.catalogItemRepository = catalogItemRepository;
        this.businessRepository = businessRepository;
        this.merchantAccessService = merchantAccessService;
        this.outboxService = outboxService;
        this.unitConversionService = unitConversionService;
        this.ingredientBatchRepository = ingredientBatchRepository;
    }

    @Transactional(readOnly = true)
    public List<InventoryDtos.IngredientResponse> listIngredients(String businessId, boolean includeInactive) {
        merchantAccessService.requireOwnedBusiness(businessId);
        List<Ingredient> items = includeInactive
                ? ingredientRepository.findByBusiness_IdOrderByNameAsc(businessId)
                : ingredientRepository.findByBusiness_IdAndActiveTrueOrderByNameAsc(businessId);
        return items.stream().map(InventoryDtos.IngredientResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public InventoryDtos.InventorySummaryResponse summary(String businessId) {
        merchantAccessService.requireOwnedBusiness(businessId);
        List<Ingredient> active = ingredientRepository.findByBusiness_IdAndActiveTrueOrderByNameAsc(businessId);
        List<Ingredient> low = active.stream().filter(Ingredient::isLowStock).toList();
        int stockValue = active.stream().mapToInt(Ingredient::stockValue).sum();
        return new InventoryDtos.InventorySummaryResponse(
                active.size(),
                low.size(),
                stockValue,
                low.stream().map(InventoryDtos.IngredientResponse::from).toList()
        );
    }

    @Transactional
    public InventoryDtos.IngredientResponse createIngredient(
            String businessId,
            InventoryDtos.CreateIngredientRequest request
    ) {
        Business business = merchantAccessService.requireOwnedBusiness(businessId);
        String name = request.name().trim();
        if (ingredientRepository.existsByBusiness_IdAndNameIgnoreCase(businessId, name)) {
            throw new ApiException(409, "An ingredient with that name already exists.");
        }
        Ingredient ingredient = new Ingredient();
        ingredient.setId(generateIngredientId());
        ingredient.setBusiness(business);
        ingredient.setName(name);
        ingredient.setUnit(normalizeUnit(request.unit()));
        ingredient.setCategory(blankToEmpty(request.category()));
        ingredient.setAvgUnitCost(request.avgUnitCost() == null ? 0 : request.avgUnitCost());
        ingredient.setQtyOnHand(normalizeQty(request.qtyOnHand()));
        ingredient.setLowStockThreshold(normalizeQty(request.lowStockThreshold()));
        ingredient.setParLevel(normalizeQty(request.parLevel()));
        ingredient.setReorderQty(normalizeQty(request.reorderQty()));
        ingredient.setSku(blankToEmpty(request.sku()));
        ingredient.setCreatedAt(Instant.now());
        Ingredient saved = ingredientRepository.save(ingredient);

        if (saved.getQtyOnHand().compareTo(BigDecimal.ZERO) > 0) {
            recordMovement(
                    business,
                    saved,
                    StockMovementType.RECEIVE,
                    saved.getQtyOnHand(),
                    saved.getAvgUnitCost(),
                    null,
                    "Opening stock",
                    "merchant"
            );
            recordBatch(business, saved, saved.getQtyOnHand(), saved.getAvgUnitCost(), "", "Opening stock", saved.getCreatedAt());
        }
        return InventoryDtos.IngredientResponse.from(saved);
    }

    @Transactional
    public InventoryDtos.IngredientResponse updateIngredient(
            String businessId,
            String ingredientId,
            InventoryDtos.UpdateIngredientRequest request
    ) {
        Ingredient ingredient = requireIngredient(businessId, ingredientId);
        if (request.name() != null && !request.name().isBlank()) {
            String name = request.name().trim();
            if (!name.equalsIgnoreCase(ingredient.getName())
                    && ingredientRepository.existsByBusiness_IdAndNameIgnoreCase(businessId, name)) {
                throw new ApiException(409, "An ingredient with that name already exists.");
            }
            ingredient.setName(name);
        }
        List<RecipeLine> activeRecipeLines = null;
        if (request.unit() != null && !request.unit().isBlank()) {
            String nextUnit = normalizeUnit(request.unit());
            if (!nextUnit.equalsIgnoreCase(ingredient.getUnit())) {
                activeRecipeLines = recipeLineRepository.findActiveByIngredientId(ingredientId);
                for (RecipeLine line : activeRecipeLines) {
                    String lineUnit = line.effectiveUnit();
                    if (lineUnit != null && !lineUnit.isBlank()) {
                        unitConversionService.validateCompatible(lineUnit, nextUnit, businessId);
                    }
                }
            }
            ingredient.setUnit(nextUnit);
        }
        if (request.category() != null) {
            ingredient.setCategory(blankToEmpty(request.category()));
        }
        if (request.avgUnitCost() != null) {
            if (request.avgUnitCost() <= 0) {
                if (activeRecipeLines == null) {
                    activeRecipeLines = recipeLineRepository.findActiveByIngredientId(ingredientId);
                }
                if (!activeRecipeLines.isEmpty()) {
                    throw new ApiException(400, "Cannot set unit cost to 0 while \"" + ingredient.getName()
                            + "\" is used in " + activeRecipeLines.size() + " active recipe line(s).");
                }
            }
            ingredient.setAvgUnitCost(request.avgUnitCost());
        }
        if (request.lowStockThreshold() != null) {
            ingredient.setLowStockThreshold(normalizeQty(request.lowStockThreshold()));
        }
        if (request.parLevel() != null) {
            ingredient.setParLevel(normalizeQty(request.parLevel()));
        }
        if (request.reorderQty() != null) {
            ingredient.setReorderQty(normalizeQty(request.reorderQty()));
        }
        if (request.sku() != null) {
            ingredient.setSku(blankToEmpty(request.sku()));
        }
        if (request.active() != null) {
            ingredient.setActive(request.active());
        }
        ingredient.setUpdatedAt(Instant.now());
        return InventoryDtos.IngredientResponse.from(ingredientRepository.save(ingredient));
    }

    @Transactional
    public InventoryDtos.IngredientResponse receiveStock(
            String businessId,
            String ingredientId,
            InventoryDtos.ReceiveStockRequest request
    ) {
        Ingredient ingredient = requireIngredient(businessId, ingredientId);
        BigDecimal qty = normalizeQty(request.qty());
        if (qty.compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(400, "Receive quantity must be greater than zero.");
        }
        int unitCost = request.unitCost();
        BigDecimal oldQty = ingredient.getQtyOnHand();
        int oldCost = ingredient.getAvgUnitCost();
        BigDecimal newQty = oldQty.add(qty);

        // Weighted average unit cost (clamp negative stock to 0 so prior deficit doesn't distort avg cost)
        int newAvg = computeWeightedAvgCost(oldQty, oldCost, qty, unitCost);

        ingredient.setQtyOnHand(newQty);
        ingredient.setAvgUnitCost(newAvg);
        Instant now = Instant.now();
        ingredient.setUpdatedAt(now);
        ingredientRepository.save(ingredient);
        recordBatch(ingredient.getBusiness(), ingredient, qty, unitCost, "", blankToEmpty(request.note()), now);

        recordMovement(
                ingredient.getBusiness(),
                ingredient,
                StockMovementType.RECEIVE,
                qty,
                unitCost,
                null,
                blankToEmpty(request.note()),
                "merchant",
                blankToEmpty(request.supplierRef()),
                blankToEmpty(request.poNumber())
        );
        maybeAlertLowStock(ingredient);
        return InventoryDtos.IngredientResponse.from(ingredient);
    }

    @Transactional
    public InventoryDtos.IngredientResponse adjustStock(
            String businessId,
            String ingredientId,
            InventoryDtos.AdjustStockRequest request
    ) {
        Ingredient ingredient = requireIngredient(businessId, ingredientId);
        BigDecimal delta = request.qtyDelta() == null ? BigDecimal.ZERO : request.qtyDelta().setScale(4, RoundingMode.HALF_UP);
        if (delta.compareTo(BigDecimal.ZERO) == 0) {
            throw new ApiException(400, "Adjustment quantity cannot be zero.");
        }
        if (request.note() == null || request.note().isBlank()) {
            throw new ApiException(400, "A reason / note is required for stock adjustments.");
        }
        BigDecimal next = ingredient.getQtyOnHand().add(delta);
        if (next.compareTo(BigDecimal.ZERO) < 0) {
            throw new ApiException(400, "Adjustment would make stock negative.");
        }
        ingredient.setQtyOnHand(next);
        Instant now = Instant.now();
        ingredient.setUpdatedAt(now);
        ingredientRepository.save(ingredient);
        if (delta.compareTo(BigDecimal.ZERO) < 0) {
            deductFromBatchesFefo(ingredient.getId(), delta.abs());
        } else {
            recordBatch(ingredient.getBusiness(), ingredient, delta, ingredient.getAvgUnitCost(), "", "Stock adjustment: " + blankToEmpty(request.note()), now);
        }

        recordMovement(
                ingredient.getBusiness(),
                ingredient,
                StockMovementType.ADJUST,
                delta,
                ingredient.getAvgUnitCost(),
                null,
                blankToEmpty(request.note()),
                "merchant"
        );
        maybeAlertLowStock(ingredient);
        return InventoryDtos.IngredientResponse.from(ingredient);
    }

    @Transactional
    public InventoryDtos.StocktakeResponse submitStocktake(
            String businessId,
            InventoryDtos.StocktakeRequest request
    ) {
        merchantAccessService.requireOwnedBusiness(businessId);
        if (request.lines() == null || request.lines().isEmpty()) {
            throw new ApiException(400, "Enter at least one counted ingredient for stocktake.");
        }

        String rawNote = blankToEmpty(request.note());
        String movementNote = rawNote.isEmpty() ? "Physical stocktake" : "Stocktake: " + rawNote;
        Instant now = Instant.now();

        Set<String> seen = new java.util.HashSet<>();
        List<InventoryDtos.StocktakeLineResult> results = new ArrayList<>();
        int adjustedCount = 0;
        int unchangedCount = 0;
        int totalVarianceCost = 0;

        for (InventoryDtos.StocktakeLineRequest line : request.lines()) {
            if (!seen.add(line.ingredientId())) {
                throw new ApiException(400, "Duplicate ingredient in stocktake.");
            }
            Ingredient ingredient = requireIngredient(businessId, line.ingredientId());
            BigDecimal expected = ingredient.getQtyOnHand().setScale(4, RoundingMode.HALF_UP);
            BigDecimal counted = normalizeQty(line.countedQty());
            if (counted.compareTo(BigDecimal.ZERO) < 0) {
                throw new ApiException(400, "Counted quantity cannot be negative for \"" + ingredient.getName() + "\".");
            }
            BigDecimal delta = counted.subtract(expected).setScale(4, RoundingMode.HALF_UP);
            int varianceCost = delta.abs()
                    .multiply(BigDecimal.valueOf(ingredient.getAvgUnitCost()))
                    .setScale(0, RoundingMode.HALF_UP)
                    .intValue();

            if (delta.compareTo(BigDecimal.ZERO) == 0) {
                unchangedCount++;
            } else {
                ingredient.setQtyOnHand(counted);
                ingredient.setUpdatedAt(now);
                ingredientRepository.save(ingredient);

                if (delta.compareTo(BigDecimal.ZERO) < 0) {
                    deductFromBatchesFefo(ingredient.getId(), delta.abs());
                } else {
                    recordBatch(
                            ingredient.getBusiness(),
                            ingredient,
                            delta,
                            ingredient.getAvgUnitCost(),
                            "",
                            movementNote,
                            now
                    );
                }

                recordMovement(
                        ingredient.getBusiness(),
                        ingredient,
                        StockMovementType.ADJUST,
                        delta,
                        ingredient.getAvgUnitCost(),
                        null,
                        movementNote,
                        "merchant"
                );
                maybeAlertLowStock(ingredient);
                adjustedCount++;
                totalVarianceCost += varianceCost;
            }

            results.add(new InventoryDtos.StocktakeLineResult(
                    ingredient.getId(),
                    ingredient.getName(),
                    ingredient.getUnit(),
                    expected,
                    counted,
                    delta,
                    varianceCost
            ));
        }

        return new InventoryDtos.StocktakeResponse(adjustedCount, unchangedCount, totalVarianceCost, results);
    }

    @Transactional
    public InventoryDtos.IngredientResponse wasteStock(
            String businessId,
            String ingredientId,
            InventoryDtos.WasteStockRequest request
    ) {
        Ingredient ingredient = requireIngredient(businessId, ingredientId);
        BigDecimal qty = normalizeQty(request.qty());
        if (qty.compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(400, "Waste quantity must be greater than zero.");
        }
        if (request.note() == null || request.note().isBlank()) {
            throw new ApiException(400, "A reason / note is required when recording waste.");
        }
        if (ingredient.getQtyOnHand().compareTo(qty) < 0) {
            throw new ApiException(400, "Not enough stock to record as waste.");
        }
        ingredient.setQtyOnHand(ingredient.getQtyOnHand().subtract(qty));
        ingredient.setUpdatedAt(Instant.now());
        ingredientRepository.save(ingredient);
        deductFromBatchesFefo(ingredient.getId(), qty);

        recordMovement(
                ingredient.getBusiness(),
                ingredient,
                StockMovementType.WASTE,
                qty.negate(),
                ingredient.getAvgUnitCost(),
                null,
                blankToEmpty(request.note()),
                "merchant"
        );
        maybeAlertLowStock(ingredient);
        return InventoryDtos.IngredientResponse.from(ingredient);
    }

    /**
     * Move stock from this branch to a sibling branch.
     * Creates a matched TRANSFER_OUT + TRANSFER_IN pair (same transferGroupId, same qty, same unit cost).
     * Adjust is for same-branch corrections only — use transfer for cross-branch moves.
     */
    @Transactional
    public InventoryDtos.TransferStockResponse transferStock(
            String fromBusinessId,
            String ingredientId,
            InventoryDtos.TransferStockRequest request
    ) {
        Ingredient source = requireIngredient(fromBusinessId, ingredientId);
        Business fromBusiness = source.getBusiness();
        String toBusinessId = request.toBusinessId().trim();
        if (toBusinessId.equals(fromBusinessId)) {
            throw new ApiException(400, "Choose a different branch to transfer to.");
        }

        Business toBusiness = businessRepository.findById(toBusinessId)
                .orElseThrow(() -> new ApiException(404, "Destination branch was not found."));
        // Ensure caller owns destination too (same merchant)
        merchantAccessService.requireOwnedBusiness(toBusinessId);
        if (!fromBusiness.getMerchantId().equals(toBusiness.getMerchantId())) {
            throw new ApiException(403, "Branches must belong to the same business.");
        }

        BigDecimal qty = normalizeQty(request.qty());
        if (qty.compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(400, "Transfer quantity must be greater than zero.");
        }
        if (source.getQtyOnHand().compareTo(qty) < 0) {
            throw new ApiException(400,
                    "Not enough stock to transfer. On hand: "
                            + source.getQtyOnHand().stripTrailingZeros().toPlainString()
                            + " " + source.getUnit()
                            + ", requested: "
                            + qty.stripTrailingZeros().toPlainString()
                            + " " + source.getUnit() + ".");
        }

        Ingredient dest = findOrCreateMatchingIngredient(toBusiness, source);
        if (!dest.getUnit().equalsIgnoreCase(source.getUnit())) {
            throw new ApiException(400,
                    "Destination ingredient \"" + dest.getName() + "\" uses unit "
                            + dest.getUnit() + ", but source uses " + source.getUnit() + ".");
        }

        int unitCost = source.getAvgUnitCost();
        String transferGroupId = "XFR-" + UUID.randomUUID().toString().substring(0, 12).toUpperCase(Locale.ROOT);
        String fromLabel = branchLabelOf(fromBusiness);
        String toLabel = branchLabelOf(toBusiness);
        String note = blankToEmpty(request.note());
        String outNote = note.isEmpty()
                ? "Transfer to " + toLabel
                : "Transfer to " + toLabel + " · " + note;
        String inNote = note.isEmpty()
                ? "Transfer from " + fromLabel
                : "Transfer from " + fromLabel + " · " + note;

        Instant now = Instant.now();

        // Source: decrease
        source.setQtyOnHand(source.getQtyOnHand().subtract(qty));
        source.setUpdatedAt(now);
        ingredientRepository.save(source);
        deductFromBatchesFefo(source.getId(), qty);

        // Dest: increase with weighted average cost (same as receive)
        BigDecimal destOldQty = dest.getQtyOnHand();
        int destOldCost = dest.getAvgUnitCost();
        BigDecimal destNewQty = destOldQty.add(qty);
        int destNewAvg = computeWeightedAvgCost(destOldQty, destOldCost, qty, unitCost);
        dest.setQtyOnHand(destNewQty);
        dest.setAvgUnitCost(destNewAvg);
        dest.setUpdatedAt(now);
        ingredientRepository.save(dest);
        recordBatch(toBusiness, dest, qty, unitCost, transferGroupId, inNote, now);
        recordTransferMovement(
                fromBusiness,
                source,
                StockMovementType.TRANSFER_OUT,
                qty.negate(),
                unitCost,
                transferGroupId,
                toBusiness.getId(),
                dest.getId(),
                outNote,
                now
        );
        recordTransferMovement(
                toBusiness,
                dest,
                StockMovementType.TRANSFER_IN,
                qty,
                unitCost,
                transferGroupId,
                fromBusiness.getId(),
                source.getId(),
                inNote,
                now
        );

        maybeAlertLowStock(source);
        maybeAlertLowStock(dest);

        return new InventoryDtos.TransferStockResponse(
                transferGroupId,
                InventoryDtos.IngredientResponse.from(source),
                InventoryDtos.IngredientResponse.from(dest),
                fromBusiness.getId(),
                toBusiness.getId(),
                fromLabel,
                toLabel,
                qty
        );
    }

    // ── Standalone Recipe Library CRUD ────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<InventoryDtos.StandaloneRecipeResponse> listRecipes(String businessId, boolean includeInactive) {
        merchantAccessService.requireOwnedBusiness(businessId);
        List<Recipe> recipes = includeInactive
                ? recipeRepository.findByBusiness_IdOrderByNameAsc(businessId)
                : recipeRepository.findByBusiness_IdAndActiveTrueOrderByNameAsc(businessId);
        if (recipes.isEmpty()) {
            return List.of();
        }
        List<String> recipeIds = recipes.stream().map(Recipe::getId).toList();
        Map<String, List<RecipeLine>> linesByRecipe = recipeLineRepository.findActiveByRecipeIdIn(recipeIds)
                .stream()
                .collect(Collectors.groupingBy(l -> l.getRecipe().getId()));
        return recipes.stream()
                .map(r -> {
                    List<InventoryDtos.RecipeLineResponse> lineResponses = linesByRecipe
                            .getOrDefault(r.getId(), List.of())
                            .stream()
                            .map(line -> toLineResponse(line, businessId))
                            .toList();
                    return toStandaloneRecipeResponse(r, lineResponses);
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public InventoryDtos.StandaloneRecipeResponse getStandaloneRecipe(String businessId, String recipeId) {
        merchantAccessService.requireOwnedBusiness(businessId);
        Recipe recipe = requireRecipe(businessId, recipeId);
        List<InventoryDtos.RecipeLineResponse> lines = recipeLineRepository
                .findActiveByRecipeId(recipeId)
                .stream()
                .map(line -> toLineResponse(line, businessId))
                .toList();
        return toStandaloneRecipeResponse(recipe, lines);
    }

    @Transactional
    public InventoryDtos.StandaloneRecipeResponse createRecipe(
            String businessId,
            InventoryDtos.CreateRecipeRequest request
    ) {
        Business business = merchantAccessService.requireOwnedBusiness(businessId);
        String name = request.name() == null ? "" : request.name().trim();
        if (name.isBlank()) {
            throw new ApiException(400, "Recipe name is required.");
        }
        if (request.lines() == null || request.lines().isEmpty()) {
            throw new ApiException(400, "A recipe must include at least one ingredient.");
        }

        String outputIngredientId = (request.outputIngredientId() != null && !request.outputIngredientId().isBlank())
                ? request.outputIngredientId().trim()
                : null;
        if (outputIngredientId != null) {
            requireIngredient(businessId, outputIngredientId);
            boolean selfRef = request.lines().stream().anyMatch(l -> outputIngredientId.equals(l.ingredientId()));
            if (selfRef) {
                throw new ApiException(400, "A prep recipe cannot use its own output ingredient as an input.");
            }
        }

        Instant now = Instant.now();
        Recipe recipe = new Recipe();
        recipe.setId("rcp-" + UUID.randomUUID().toString().substring(0, 8));
        recipe.setBusiness(business);
        recipe.setName(name);
        recipe.setDescription(request.description() != null ? request.description().trim() : "");
        recipe.setYieldPortions(request.yieldPortions() != null ? request.yieldPortions() : BigDecimal.ONE);
        recipe.setOutputIngredientId(outputIngredientId);
        recipe.setActive(true);
        recipe.setCreatedAt(now);
        recipe.setUpdatedAt(now);
        recipe = recipeRepository.save(recipe);

        List<RecipeLine> savedLines = saveRecipeLinesForRecipe(businessId, recipe, request.lines(), 1, now);
        List<InventoryDtos.RecipeLineResponse> lineResponses = savedLines.stream()
                .map(line -> toLineResponse(line, businessId))
                .toList();
        return toStandaloneRecipeResponse(recipe, lineResponses);
    }

    @Transactional
    public InventoryDtos.StandaloneRecipeResponse updateRecipe(
            String businessId,
            String recipeId,
            InventoryDtos.UpdateRecipeRequest request
    ) {
        merchantAccessService.requireOwnedBusiness(businessId);
        Recipe recipe = requireRecipe(businessId, recipeId);
        Instant now = Instant.now();

        if (request.name() != null) {
            String name = request.name().trim();
            if (name.isBlank()) {
                throw new ApiException(400, "Recipe name cannot be blank.");
            }
            recipe.setName(name);
        }
        if (request.description() != null) {
            recipe.setDescription(request.description().trim());
        }
        if (request.yieldPortions() != null) {
            recipe.setYieldPortions(request.yieldPortions());
        }
        if (request.outputIngredientId() != null) {
            String nextOutputId = request.outputIngredientId().isBlank() ? null : request.outputIngredientId().trim();
            if (nextOutputId != null) {
                requireIngredient(businessId, nextOutputId);
            }
            recipe.setOutputIngredientId(nextOutputId);
        }
        if (request.active() != null) {
            if (!request.active()) {
                long linked = catalogItemRepository.countByBusiness_IdAndRecipeId(businessId, recipeId);
                if (linked > 0) {
                    throw new ApiException(409, "Cannot archive recipe while " + linked + " menu item(s) still link to it.");
                }
            }
            recipe.setActive(request.active());
        }
        recipe.setUpdatedAt(now);
        recipe = recipeRepository.save(recipe);

        List<RecipeLine> activeLines;
        String currentOutputId = recipe.getOutputIngredientId();
        if (request.lines() != null) {
            if (request.lines().isEmpty()) {
                throw new ApiException(400, "A recipe must include at least one ingredient.");
            }
            if (currentOutputId != null
                    && request.lines().stream().anyMatch(l -> currentOutputId.equals(l.ingredientId()))) {
                throw new ApiException(400, "A prep recipe cannot use its own output ingredient as an input.");
            }
            recipeLineRepository.expireActiveLinesForRecipe(recipeId, now);
            recipeLineRepository.flush();
            int nextVersion = recipeLineRepository.maxVersionForRecipe(recipeId) + 1;
            activeLines = saveRecipeLinesForRecipe(businessId, recipe, request.lines(), nextVersion, now);
        } else {
            activeLines = recipeLineRepository.findActiveByRecipeId(recipeId);
            if (currentOutputId != null
                    && activeLines.stream().anyMatch(l -> currentOutputId.equals(l.getIngredient().getId()))) {
                throw new ApiException(400, "A prep recipe cannot use its own output ingredient as an input.");
            }
        }

        List<InventoryDtos.RecipeLineResponse> lineResponses = activeLines.stream()
                .map(line -> toLineResponse(line, businessId))
                .toList();
        return toStandaloneRecipeResponse(recipe, lineResponses);
    }

    @Transactional
    public void deleteRecipe(String businessId, String recipeId) {
        merchantAccessService.requireOwnedBusiness(businessId);
        Recipe recipe = requireRecipe(businessId, recipeId);
        long linked = catalogItemRepository.countByBusiness_IdAndRecipeId(businessId, recipeId);
        if (linked > 0) {
            throw new ApiException(409, "Cannot delete recipe while " + linked + " menu item(s) still link to it. Update or delete those items first.");
        }
        recipe.setActive(false);
        recipe.setUpdatedAt(Instant.now());
        recipeRepository.save(recipe);
    }

    public void deleteIngredient(String businessId, String ingredientId) {
        merchantAccessService.requireOwnedBusiness(businessId);
        Ingredient ingredient = requireIngredient(businessId, ingredientId);
        long usedInRecipes = recipeLineRepository.countActiveRecipeLinesByIngredientId(ingredientId);
        if (usedInRecipes > 0) {
            throw new ApiException(409, "Cannot delete ingredient while it is used in " + usedInRecipes + " active recipe line(s). Remove it from recipes first.");
        }
        ingredient.setActive(false);
        ingredient.setUpdatedAt(Instant.now());
        ingredientRepository.save(ingredient);
    }

    private List<RecipeLine> saveRecipeLinesForRecipe(
            String businessId,
            Recipe recipe,
            List<InventoryDtos.RecipeLineRequest> requests,
            int version,
            Instant now
    ) {
        List<RecipeLine> saved = new ArrayList<>();
        Map<String, Boolean> seen = new HashMap<>();
        for (InventoryDtos.RecipeLineRequest lineReq : requests) {
            if (seen.putIfAbsent(lineReq.ingredientId(), true) != null) {
                throw new ApiException(400, "Duplicate ingredient in recipe.");
            }
            Ingredient ingredient = requireIngredient(businessId, lineReq.ingredientId());
            if (ingredient.getAvgUnitCost() <= 0) {
                throw new ApiException(400, "Ingredient \"" + ingredient.getName() + "\" has no unit cost. "
                        + "Record a purchase or set its unit cost before adding it to a recipe, so COGS is accurate.");
            }
            String lineUnit = lineReq.lineUnit() != null ? lineReq.lineUnit().trim() : "";
            if (!lineUnit.isBlank()) {
                normalizeUnit(lineUnit);
            }
            String stockUnit = ingredient.getUnit();
            if (!lineUnit.isBlank()
                    && !lineUnit.equalsIgnoreCase(stockUnit)
                    && lineReq.lineUnitsPerStockUnit() != null) {
                unitConversionService.upsertBusinessPair(
                        businessId, stockUnit, lineUnit, lineReq.lineUnitsPerStockUnit());
            }
            if (!lineUnit.isBlank()) {
                unitConversionService.validateCompatible(lineUnit, stockUnit, businessId);
            }
            RecipeLine line = new RecipeLine();
            line.setRecipe(recipe);
            line.setCatalogItem(null);
            line.setIngredient(ingredient);
            line.setQtyPerSale(normalizeQty(lineReq.qtyPerSale()));
            line.setLineUnit(lineUnit);
            line.setEffectiveFrom(now);
            line.setEffectiveTo(null);
            line.setRecipeVersion(version);
            if (line.getQtyPerSale().compareTo(BigDecimal.ZERO) <= 0) {
                throw new ApiException(400, "Recipe quantity must be greater than zero.");
            }
            saved.add(recipeLineRepository.save(line));
        }
        return saved;
    }

    private Recipe requireRecipe(String businessId, String recipeId) {
        return recipeRepository.findByIdAndBusiness_Id(recipeId, businessId)
                .orElseThrow(() -> new ApiException(404, "Recipe was not found."));
    }

    private InventoryDtos.StandaloneRecipeResponse toStandaloneRecipeResponse(
            Recipe recipe,
            List<InventoryDtos.RecipeLineResponse> lines
    ) {
        int estimatedTotal = lines.stream().mapToInt(InventoryDtos.RecipeLineResponse::estimatedCost).sum();
        BigDecimal yield = recipe.getYieldPortions();
        int costPerPortion = yield.compareTo(BigDecimal.ONE) == 0
                ? estimatedTotal
                : BigDecimal.valueOf(estimatedTotal)
                        .divide(yield, 0, RoundingMode.HALF_UP)
                        .intValue();
        long linkedCount = catalogItemRepository.countByBusiness_IdAndRecipeId(
                recipe.getBusiness().getId(), recipe.getId());
        String outId = recipe.getOutputIngredientId();
        Ingredient outIng = (outId != null && !outId.isBlank())
                ? ingredientRepository.findById(outId).orElse(null)
                : null;
        return new InventoryDtos.StandaloneRecipeResponse(
                recipe.getId(),
                recipe.getName(),
                recipe.getDescription(),
                yield,
                outIng != null ? outIng.getId() : null,
                outIng != null ? outIng.getName() : null,
                outIng != null ? outIng.getUnit() : null,
                recipe.isActive(),
                estimatedTotal,
                costPerPortion,
                linkedCount,
                recipe.getCreatedAt(),
                recipe.getUpdatedAt(),
                lines
        );
    }

    @Transactional
    public InventoryDtos.ProducePrepBatchResponse producePrepBatch(
            String businessId,
            String recipeId,
            InventoryDtos.ProducePrepBatchRequest request
    ) {
        merchantAccessService.requireOwnedBusiness(businessId);
        Recipe recipe = requireRecipe(businessId, recipeId);
        if (!recipe.isActive()) {
            throw new ApiException(400, "Cannot produce a batch from an archived recipe.");
        }
        if (recipe.getOutputIngredientId() == null || recipe.getOutputIngredientId().isBlank()) {
            throw new ApiException(400, "This recipe is not linked to a prep output ingredient.");
        }
        BigDecimal batches = request.batches() == null ? BigDecimal.ZERO : request.batches().setScale(2, RoundingMode.HALF_UP);
        if (batches.compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(400, "Batch count must be greater than zero.");
        }
        List<RecipeLine> activeLines = recipeLineRepository.findActiveByRecipeId(recipeId);
        if (activeLines.isEmpty()) {
            throw new ApiException(400, "Prep recipe has no ingredient lines.");
        }

        Ingredient outputIngredient = requireIngredient(businessId, recipe.getOutputIngredientId());
        Business business = recipe.getBusiness();
        Instant now = Instant.now();
        String batchLabel = batches.stripTrailingZeros().toPlainString();
        String extraNote = blankToEmpty(request.note());
        String movementNote = "Prep batch: " + recipe.getName() + " × " + batchLabel
                + (extraNote.isEmpty() ? "" : " · " + extraNote);

        int totalCost = 0;
        for (RecipeLine line : activeLines) {
            Ingredient raw = line.getIngredient();
            BigDecimal rawLineQty = line.getQtyPerSale().multiply(batches).setScale(4, RoundingMode.HALF_UP);
            BigDecimal consumeQty = unitConversionService.toIngredientUnit(
                    rawLineQty, line.effectiveUnit(), raw.getUnit(), businessId);
            int rawUnitCost = raw.getAvgUnitCost();
            int lineCost = consumeQty.multiply(BigDecimal.valueOf(rawUnitCost))
                    .setScale(0, RoundingMode.HALF_UP)
                    .intValue();
            totalCost += lineCost;

            raw.setQtyOnHand(raw.getQtyOnHand().subtract(consumeQty));
            raw.setUpdatedAt(now);
            ingredientRepository.save(raw);
            deductFromBatchesFefo(raw.getId(), consumeQty);

            recordMovement(
                    business,
                    raw,
                    StockMovementType.CONSUME,
                    consumeQty.negate(),
                    rawUnitCost,
                    null,
                    movementNote,
                    "merchant"
            );
            maybeAlertLowStock(raw);
        }

        BigDecimal producedQty = recipe.getYieldPortions().multiply(batches).setScale(4, RoundingMode.HALF_UP);
        int unitCost = producedQty.compareTo(BigDecimal.ZERO) > 0
                ? BigDecimal.valueOf(totalCost).divide(producedQty, 0, RoundingMode.HALF_UP).intValue()
                : 0;
        if (totalCost > 0 && unitCost <= 0) {
            unitCost = 1;
        }

        BigDecimal oldOutQty = outputIngredient.getQtyOnHand();
        int oldOutCost = outputIngredient.getAvgUnitCost();
        BigDecimal newOutQty = oldOutQty.add(producedQty);
        int newOutAvg = computeWeightedAvgCost(oldOutQty, oldOutCost, producedQty, unitCost);

        outputIngredient.setQtyOnHand(newOutQty);
        outputIngredient.setAvgUnitCost(newOutAvg);
        outputIngredient.setUpdatedAt(now);
        ingredientRepository.save(outputIngredient);

        com.scanny.entity.IngredientBatch batch = new com.scanny.entity.IngredientBatch();
        batch.setBusiness(business);
        batch.setIngredient(outputIngredient);
        batch.setBatchNumber("PREP-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT));
        batch.setQtyOriginal(producedQty);
        batch.setQtyRemaining(producedQty);
        batch.setUnitCost(unitCost);
        batch.setExpiryDate(request.expiryDate());
        batch.setReceivedAt(now);
        batch.setNotes(movementNote);
        ingredientBatchRepository.save(batch);

        recordMovement(
                business,
                outputIngredient,
                StockMovementType.RECEIVE,
                producedQty,
                unitCost,
                null,
                movementNote,
                "merchant"
        );
        maybeAlertLowStock(outputIngredient);

        return new InventoryDtos.ProducePrepBatchResponse(
                recipe.getId(),
                recipe.getName(),
                outputIngredient.getId(),
                outputIngredient.getName(),
                outputIngredient.getUnit(),
                batches,
                producedQty,
                totalCost,
                unitCost,
                newOutQty
        );
    }

    @Transactional(readOnly = true)
    public InventoryDtos.RecipeResponse getRecipe(String businessId, String catalogItemId) {
        merchantAccessService.requireOwnedBusiness(businessId);
        CatalogItem item = requireFoodItem(businessId, catalogItemId);
        List<InventoryDtos.RecipeLineResponse> lines = recipeLineRepository
                .findActiveByItemId(catalogItemId)
                .stream()
                .map(line -> toLineResponse(line, businessId))
                .toList();
        return toRecipeResponse(item, lines);
    }

    @Transactional
    public InventoryDtos.RecipeResponse setRecipe(
            String businessId,
            String catalogItemId,
            InventoryDtos.SetRecipeRequest request
    ) {
        merchantAccessService.requireOwnedBusiness(businessId);
        CatalogItem item = requireFoodItem(businessId, catalogItemId);

        Instant now = Instant.now();

        // Version: stamp effectiveTo on all currently active lines (no hard delete)
        recipeLineRepository.expireActiveLines(catalogItemId, now);
        recipeLineRepository.flush();

        int nextVersion = recipeLineRepository.maxVersionForItem(catalogItemId) + 1;

        List<RecipeLine> saved = new ArrayList<>();
        Map<String, Boolean> seen = new HashMap<>();
        for (InventoryDtos.RecipeLineRequest lineReq : request.lines()) {
            if (seen.putIfAbsent(lineReq.ingredientId(), true) != null) {
                throw new ApiException(400, "Duplicate ingredient in recipe.");
            }
            Ingredient ingredient = requireIngredient(businessId, lineReq.ingredientId());
            if (ingredient.getAvgUnitCost() <= 0) {
                throw new ApiException(400, "Ingredient \"" + ingredient.getName() + "\" has no unit cost. "
                        + "Record a purchase or set its unit cost before adding it to a recipe, so COGS is accurate.");
            }
            String lineUnit = lineReq.lineUnit() != null ? lineReq.lineUnit().trim() : "";
            if (!lineUnit.isBlank()) {
                normalizeUnit(lineUnit); // allowlist check
            }

            String stockUnit = ingredient.getUnit();
            // Flexible UOM: merchant can say "1 bunch = 25 pcs" when plating matooke, etc.
            if (!lineUnit.isBlank()
                    && !lineUnit.equalsIgnoreCase(stockUnit)
                    && lineReq.lineUnitsPerStockUnit() != null) {
                unitConversionService.upsertBusinessPair(
                        businessId, stockUnit, lineUnit, lineReq.lineUnitsPerStockUnit());
            }

            // Validate unit compatibility — custom conversion, then same-family built-ins
            if (!lineUnit.isBlank()) {
                unitConversionService.validateCompatible(lineUnit, stockUnit, businessId);
            }

            RecipeLine line = new RecipeLine();
            line.setCatalogItem(item);
            line.setIngredient(ingredient);
            line.setQtyPerSale(normalizeQty(lineReq.qtyPerSale()));
            line.setLineUnit(lineUnit);
            line.setEffectiveFrom(now);
            line.setEffectiveTo(null);
            line.setRecipeVersion(nextVersion);
            if (line.getQtyPerSale().compareTo(BigDecimal.ZERO) <= 0) {
                throw new ApiException(400, "Recipe quantity must be greater than zero.");
            }
            saved.add(recipeLineRepository.save(line));
        }

        List<InventoryDtos.RecipeLineResponse> lines = saved.stream()
                .map(line -> toLineResponse(line, businessId))
                .toList();
        return toRecipeResponse(item, lines);
    }

    @Transactional(readOnly = true)
    public List<InventoryDtos.UnitConversionResponse> listUnitConversions(String businessId) {
        merchantAccessService.requireOwnedBusiness(businessId);
        return unitConversionService.listForBusiness(businessId).stream()
                .map(c -> new InventoryDtos.UnitConversionResponse(
                        c.getFromUnit(),
                        c.getToUnit(),
                        c.getFactor(),
                        c.getBusinessId() != null && !c.getBusinessId().isBlank()
                ))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<InventoryDtos.StockMovementResponse> listMovements(String businessId, int limit) {
        merchantAccessService.requireOwnedBusiness(businessId);
        int safeLimit = Math.min(Math.max(limit, 1), 200);
        return stockMovementRepository
                .findByBusiness_IdOrderByCreatedAtDesc(businessId, PageRequest.of(0, safeLimit))
                .stream()
                .map(InventoryDtos.StockMovementResponse::from)
                .toList();
    }

    /**
     * Internal receive — used by PurchaseOrderService when receiving a PO.
     * Skips the merchant access check (caller already verified access).
     */
    @Transactional
    public void receiveStockInternal(Ingredient ingredient, java.math.BigDecimal qty, int unitCost, String note, String actor) {
        java.math.BigDecimal oldQty = ingredient.getQtyOnHand();
        int oldCost = ingredient.getAvgUnitCost();
        java.math.BigDecimal newQty = oldQty.add(qty);
        int newAvg = computeWeightedAvgCost(oldQty, oldCost, qty, unitCost);
        ingredient.setQtyOnHand(newQty);
        ingredient.setAvgUnitCost(newAvg);
        ingredient.setUpdatedAt(java.time.Instant.now());
        ingredientRepository.save(ingredient);
        recordMovement(ingredient.getBusiness(), ingredient, StockMovementType.RECEIVE,
            qty, unitCost, null, note, actor);
        maybeAlertLowStock(ingredient);
    }

    /**
     * Variance report: compares theoretical consumption (from recipes × paid orders)
     * to actual CONSUME movements for a given period.
     * Returns one row per ingredient that has any recipe usage in the period.
     */
    @Transactional(readOnly = true)
    public List<InventoryDtos.VarianceRow> varianceReport(String businessId,
            java.time.Instant from, java.time.Instant to) {
        merchantAccessService.requireOwnedBusiness(businessId);

        List<StockMovement> consumeMovements = stockMovementRepository
            .findByBusiness_IdAndMovementTypeAndCreatedAtBetween(
                businessId, StockMovementType.CONSUME, from, to);

        List<StockMovement> reverseMovements = stockMovementRepository
            .findByBusiness_IdAndMovementTypeAndCreatedAtBetween(
                businessId, StockMovementType.CONSUME_REVERSE, from, to);

        List<StockMovement> receiveMovements = stockMovementRepository
            .findByBusiness_IdAndMovementTypeAndCreatedAtBetween(
                businessId, StockMovementType.RECEIVE, from, to);

        List<StockMovement> wasteMovements = stockMovementRepository
            .findByBusiness_IdAndMovementTypeAndCreatedAtBetween(
                businessId, StockMovementType.WASTE, from, to);

        List<StockMovement> adjustMovements = stockMovementRepository
            .findByBusiness_IdAndMovementTypeAndCreatedAtBetween(
                businessId, StockMovementType.ADJUST, from, to);

        List<StockMovement> transferInMovements = stockMovementRepository
            .findByBusiness_IdAndMovementTypeAndCreatedAtBetween(
                businessId, StockMovementType.TRANSFER_IN, from, to);

        List<StockMovement> transferOutMovements = stockMovementRepository
            .findByBusiness_IdAndMovementTypeAndCreatedAtBetween(
                businessId, StockMovementType.TRANSFER_OUT, from, to);

        java.util.Map<String, BigDecimal> grossConsume = new java.util.HashMap<>();
        java.util.Map<String, BigDecimal> reversed = new java.util.HashMap<>();
        java.util.Map<String, BigDecimal> received = new java.util.HashMap<>();
        java.util.Map<String, BigDecimal> wasted = new java.util.HashMap<>();
        // Signed sum of ADJUST movements: negative = shortage/shrinkage, positive = surplus
        java.util.Map<String, BigDecimal> adjustNet = new java.util.HashMap<>();

        for (StockMovement m : consumeMovements) {
            grossConsume.merge(m.getIngredient().getId(), m.getQtyDelta().abs(), BigDecimal::add);
        }
        for (StockMovement m : reverseMovements) {
            reversed.merge(m.getIngredient().getId(), m.getQtyDelta().abs(), BigDecimal::add);
        }
        for (StockMovement m : receiveMovements) {
            received.merge(m.getIngredient().getId(), m.getQtyDelta().abs(), BigDecimal::add);
        }
        for (StockMovement m : transferInMovements) {
            received.merge(m.getIngredient().getId(), m.getQtyDelta().abs(), BigDecimal::add);
        }
        for (StockMovement m : transferOutMovements) {
            received.merge(m.getIngredient().getId(), m.getQtyDelta().abs().negate(), BigDecimal::add);
        }
        for (StockMovement m : wasteMovements) {
            wasted.merge(m.getIngredient().getId(), m.getQtyDelta().abs(), BigDecimal::add);
        }
        for (StockMovement m : adjustMovements) {
            adjustNet.merge(m.getIngredient().getId(), m.getQtyDelta(), BigDecimal::add);
        }

        java.util.Set<String> allIds = new java.util.HashSet<>();
        allIds.addAll(grossConsume.keySet());
        allIds.addAll(reversed.keySet());
        allIds.addAll(received.keySet());
        allIds.addAll(wasted.keySet());
        allIds.addAll(adjustNet.keySet());

        List<Ingredient> ingredients = ingredientRepository.findAllById(allIds);
        java.util.Map<String, Ingredient> byId = ingredients.stream()
            .collect(java.util.stream.Collectors.toMap(Ingredient::getId, i -> i));

        return allIds.stream()
            .map(id -> {
                Ingredient ing = byId.get(id);
                if (ing == null) return null;
                BigDecimal theor = grossConsume.getOrDefault(id, BigDecimal.ZERO)
                    .subtract(reversed.getOrDefault(id, BigDecimal.ZERO));
                if (theor.compareTo(BigDecimal.ZERO) < 0) {
                    theor = BigDecimal.ZERO;
                }
                BigDecimal wasteQty = wasted.getOrDefault(id, BigDecimal.ZERO);
                BigDecimal adjSigned = adjustNet.getOrDefault(id, BigDecimal.ZERO);
                // Actual usage = recipe consumption + waste - signed adjustment
                // (a negative stocktake adjustment means more stock left than expected)
                BigDecimal actual = theor.add(wasteQty).subtract(adjSigned);
                if (actual.compareTo(BigDecimal.ZERO) < 0) {
                    actual = BigDecimal.ZERO;
                }
                BigDecimal variance = actual.subtract(theor);
                int cost = (int) Math.round(variance.abs().doubleValue() * ing.getAvgUnitCost());
                return new InventoryDtos.VarianceRow(
                    id, ing.getName(), ing.getUnit(),
                    received.getOrDefault(id, BigDecimal.ZERO),
                    theor, actual,
                    wasteQty,
                    variance, cost, ing.getAvgUnitCost()
                );
            })
            .filter(java.util.Objects::nonNull)
            .sorted(java.util.Comparator.comparingInt(InventoryDtos.VarianceRow::varianceCost).reversed())
            .toList();
    }

    /**
     * Update par level and reorder quantity for an ingredient.
     */
    @Transactional
    public InventoryDtos.IngredientResponse updateParLevel(String businessId, String ingredientId,
            InventoryDtos.UpdateParLevelRequest request) {
        Ingredient ingredient = requireIngredient(businessId, ingredientId);
        if (request.parLevel() != null) {
            ingredient.setParLevel(request.parLevel().setScale(4, java.math.RoundingMode.HALF_UP));
        }
        if (request.reorderQty() != null) {
            ingredient.setReorderQty(request.reorderQty().setScale(4, java.math.RoundingMode.HALF_UP));
        }
        if (request.supplierId() != null) {
            ingredient.setSupplierId(request.supplierId().isBlank() ? null : request.supplierId().trim());
        }
        ingredient.setUpdatedAt(java.time.Instant.now());
        return InventoryDtos.IngredientResponse.from(ingredientRepository.save(ingredient));
    }

    /**
     * Consume recipe ingredients for a newly paid order and lock COGS on lines.
     * Safe to call multiple times -- no-ops if already consumed.
     */
    @Transactional
    public void consumeForPaidOrder(Order order) {
        if (order == null || order.isInventoryConsumed()) {
            return;
        }
        if (stockMovementRepository.existsByOrderId(order.getId())) {
            order.setInventoryConsumed(true);
            return;
        }

        Business business = order.getBusiness();
        List<OrderLineItem> lines = order.getItems();
        if (lines == null || lines.isEmpty()) {
            order.setInventoryConsumed(true);
            order.setCogsTotal(0);
            return;
        }

        // Resolve recipe version active at order payment time
        Instant paidAt = order.getUpdatedAt() != null ? order.getUpdatedAt() : Instant.now();

        Set<String> itemIds = lines.stream().map(OrderLineItem::getItemId).collect(Collectors.toSet());
        Map<String, CatalogItem> catalogById = catalogItemRepository.findAllById(itemIds).stream()
                .collect(Collectors.toMap(CatalogItem::getId, c -> c));

        // Load standalone recipes linked to catalog items + their versioned lines at paidAt
        Set<String> recipeIds = catalogById.values().stream()
                .map(CatalogItem::getRecipeId)
                .filter(id -> id != null && !id.isBlank())
                .collect(Collectors.toSet());
        Map<String, Recipe> recipeById = recipeIds.isEmpty()
                ? Map.of()
                : recipeRepository.findAllById(recipeIds).stream()
                        .collect(Collectors.toMap(Recipe::getId, r -> r));
        Map<String, List<RecipeLine>> linesByRecipeId = new HashMap<>();
        for (String recipeId : recipeIds) {
            List<RecipeLine> versionedLines = recipeLineRepository.findActiveByRecipeAtTime(recipeId, paidAt);
            if (versionedLines.isEmpty()) {
                versionedLines = recipeLineRepository.findActiveByRecipeId(recipeId);
            }
            if (!versionedLines.isEmpty()) {
                linesByRecipeId.put(recipeId, versionedLines);
            }
        }

        // Legacy fallback: direct catalogItem recipe lines if any still exist
        Map<String, List<RecipeLine>> legacyByItem = new HashMap<>();
        for (String itemId : itemIds) {
            CatalogItem ci = catalogById.get(itemId);
            if (ci != null && ci.getRecipeId() != null) continue;
            List<RecipeLine> versionedLines = recipeLineRepository.findActiveAtTime(itemId, paidAt);
            if (!versionedLines.isEmpty()) {
                legacyByItem.put(itemId, versionedLines);
            }
        }

        int orderCogs = 0;
        boolean anyUnderStock = false;

        for (OrderLineItem line : lines) {
            CatalogItem catalogItem = catalogById.get(line.getItemId());
            String linkedRecipeId = catalogItem != null ? catalogItem.getRecipeId() : null;
            List<RecipeLine> recipe = linkedRecipeId != null
                    ? linesByRecipeId.getOrDefault(linkedRecipeId, List.of())
                    : legacyByItem.getOrDefault(line.getItemId(), List.of());

            if (recipe.isEmpty()) {
                // Fallback to assumed production cost when no recipe is linked
                Integer assumed = catalogItem != null ? catalogItem.getAssumedProductionCost() : null;
                int assumedCogs = (assumed != null && assumed > 0)
                        ? assumed * Math.max(0, line.getQuantity())
                        : 0;
                line.setCostAmount(assumedCogs);
                orderCogs += assumedCogs;
                continue;
            }

            BigDecimal yieldPortions = (linkedRecipeId != null && recipeById.containsKey(linkedRecipeId))
                    ? recipeById.get(linkedRecipeId).getYieldPortions()
                    : BigDecimal.ONE;
            BigDecimal portions = BigDecimal.valueOf(line.getQuantity());
            int lineCogs = 0;
            for (RecipeLine recipeLine : recipe) {
                Ingredient ingredient = recipeLine.getIngredient();
                BigDecimal lineQty = recipeLine.getQtyPerSale()
                        .multiply(portions)
                        .divide(yieldPortions, 4, RoundingMode.HALF_UP);
                String lineUnit = recipeLine.effectiveUnit();
                String ingredientUnit = ingredient.getUnit();

                // Convert from recipe line unit to ingredient stocked unit — DB lookup first
                BigDecimal consumeQty = unitConversionService.toIngredientUnit(
                    lineQty, lineUnit, ingredientUnit, business.getId());

                int unitCost = ingredient.getAvgUnitCost();
                int cost = consumeQty.multiply(BigDecimal.valueOf(unitCost))
                        .setScale(0, RoundingMode.HALF_UP)
                        .intValue();
                lineCogs += cost;

                BigDecimal nextQty = ingredient.getQtyOnHand().subtract(consumeQty);
                // Allow negative — don't block paid orders; flag for review instead.
                if (nextQty.compareTo(BigDecimal.ZERO) < 0) {
                    anyUnderStock = true;
                }
                ingredient.setQtyOnHand(nextQty);
                ingredient.setUpdatedAt(Instant.now());
                ingredientRepository.save(ingredient);
                deductFromBatchesFefo(ingredient.getId(), consumeQty);

                recordMovement(
                        business,
                        ingredient,
                        StockMovementType.CONSUME,
                        consumeQty.negate(),
                        unitCost,
                        order.getId(),
                        "Order " + order.getId() + " · " + line.getName(),
                        "system"
                );
                maybeAlertLowStock(ingredient);
            }
            line.setCostAmount(lineCogs);
            orderCogs += lineCogs;
        }

        order.setCogsTotal(orderCogs);
        order.setInventoryConsumed(true);
        order.setInventoryUnderStock(anyUnderStock);

        if (anyUnderStock) {
            outboxService.enqueueRealtime(
                "orders:" + business.getId(),
                "INVENTORY_UNDER_STOCK",
                business.getId(),
                Map.of("orderId", order.getId(), "businessId", business.getId())
            );
        }
    }

    /**
     * Reverse inventory consumption for a refunded/voided order.
     * Credits back exact quantities from original CONSUME movements (not from current recipe state).
     * Writes CONSUME_REVERSE movements for each original CONSUME row.
     * Idempotent: no-op if CONSUME_REVERSE movements already exist for this order.
     */
    @Transactional
    public void reverseConsumeForOrder(Order order) {
        if (order == null) return;

        // Idempotency: already reversed?
        if (stockMovementRepository.existsByOrderIdAndMovementType(order.getId(), StockMovementType.CONSUME_REVERSE)) {
            return;
        }

        List<StockMovement> originalConsumes = stockMovementRepository
            .findByOrderIdAndMovementType(order.getId(), StockMovementType.CONSUME);

        if (originalConsumes.isEmpty()) {
            // Assumed-production-cost orders have no CONSUME stock movements,
            // but still carry locked COGS that must be reversed on refund/void.
            if (order.getCogsTotal() > 0 || order.isInventoryUnderStock()) {
                if (order.getItems() != null) {
                    for (OrderLineItem line : order.getItems()) {
                        line.setCostAmount(0);
                    }
                }
                order.setCogsTotal(0);
                order.setInventoryUnderStock(false);
            }
            return;
        }

        Business business = order.getBusiness();
        Instant now = Instant.now();

        for (StockMovement original : originalConsumes) {
            Ingredient ingredient = original.getIngredient();
            // qtyDelta on CONSUME is negative — credit back by negating (making it positive)
            BigDecimal creditQty = original.getQtyDelta().negate().abs();
            int unitCost = original.getUnitCost();

            ingredient.setQtyOnHand(ingredient.getQtyOnHand().add(creditQty));
            ingredient.setUpdatedAt(now);
            ingredientRepository.save(ingredient);
            recordBatch(business, ingredient, creditQty, unitCost, "", "Reversal of order " + order.getId(), now);

            StockMovement reverse = new StockMovement();
            reverse.setBusiness(business);
            reverse.setIngredient(ingredient);
            reverse.setMovementType(StockMovementType.CONSUME_REVERSE);
            reverse.setQtyDelta(creditQty);
            reverse.setUnitCost(unitCost);
            reverse.setOrderId(order.getId());
            reverse.setNote("Reversal of order " + order.getId());
            reverse.setActor("system");
            reverse.setCreatedAt(now);
            stockMovementRepository.save(reverse);
        }

        // Reverse COGS on the order and its line items
        if (order.getItems() != null) {
            for (OrderLineItem line : order.getItems()) {
                line.setCostAmount(0);
            }
        }
        order.setCogsTotal(0);
        order.setInventoryUnderStock(false);
        // Keep inventoryConsumed = true so we don't re-consume if someone mistakenly re-pays
        // The CONSUME_REVERSE rows serve as the idempotency guard.
    }

    private InventoryDtos.RecipeLineResponse toLineResponse(RecipeLine line, String businessId) {
        Ingredient ingredient = line.getIngredient();
        BigDecimal qty = line.getQtyPerSale();
        String effectiveLineUnit = line.effectiveUnit();
        int estimated = unitConversionService.estimateCost(
                qty,
                effectiveLineUnit,
                ingredient.getUnit(),
                ingredient.getAvgUnitCost(),
                businessId
        );
        return new InventoryDtos.RecipeLineResponse(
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

    private InventoryDtos.RecipeResponse toRecipeResponse(
            CatalogItem item,
            List<InventoryDtos.RecipeLineResponse> lines
    ) {
        int estimated = lines.stream().mapToInt(InventoryDtos.RecipeLineResponse::estimatedCost).sum();
        int sell = item.getPrice();
        Integer margin = null;
        if (sell > 0) {
            margin = (int) Math.round(((sell - estimated) * 100.0) / sell);
        }
        return new InventoryDtos.RecipeResponse(
                item.getId(),
                item.getName(),
                sell,
                estimated,
                margin,
                lines
        );
    }

    private CatalogItem requireFoodItem(String businessId, String catalogItemId) {
        CatalogItem item = catalogItemRepository.findByBusinessIdAndIdIn(businessId, List.of(catalogItemId))
                .stream()
                .findFirst()
                .orElseThrow(() -> new ApiException(404, "Catalog item was not found."));
        if (item.getItemKind() != null && item.getItemKind() != ItemKind.FOOD) {
            throw new ApiException(400, "Recipes apply to food items only.");
        }
        return item;
    }

    private Ingredient requireIngredient(String businessId, String ingredientId) {
        merchantAccessService.requireOwnedBusiness(businessId);
        return ingredientRepository.findByIdAndBusiness_Id(ingredientId, businessId)
                .orElseThrow(() -> new ApiException(404, "Ingredient was not found."));
    }

    private void recordMovement(
            Business business,
            Ingredient ingredient,
            StockMovementType type,
            BigDecimal qtyDelta,
            int unitCost,
            String orderId,
            String note,
            String actor
    ) {
        recordMovement(business, ingredient, type, qtyDelta, unitCost, orderId, note, actor, "", "");
    }

    private void recordMovement(
            Business business,
            Ingredient ingredient,
            StockMovementType type,
            BigDecimal qtyDelta,
            int unitCost,
            String orderId,
            String note,
            String actor,
            String supplierRef,
            String poNumber
    ) {
        StockMovement movement = new StockMovement();
        movement.setBusiness(business);
        movement.setIngredient(ingredient);
        movement.setMovementType(type);
        movement.setQtyDelta(qtyDelta);
        movement.setUnitCost(unitCost);
        movement.setOrderId(orderId);
        movement.setNote(note == null ? "" : note);
        movement.setActor(actor == null ? "merchant" : actor);
        movement.setSupplierRef(supplierRef == null ? "" : supplierRef);
        movement.setPoNumber(poNumber == null ? "" : poNumber);
        movement.setCreatedAt(Instant.now());
        stockMovementRepository.save(movement);
    }

    private void recordTransferMovement(
            Business business,
            Ingredient ingredient,
            StockMovementType type,
            BigDecimal qtyDelta,
            int unitCost,
            String transferGroupId,
            String relatedBusinessId,
            String relatedIngredientId,
            String note,
            Instant createdAt
    ) {
        recordTransferMovement(
                business,
                ingredient,
                type,
                qtyDelta,
                unitCost,
                transferGroupId,
                relatedBusinessId,
                relatedIngredientId,
                note,
                createdAt,
                null,
                "merchant"
        );
    }

    private void recordTransferMovement(
            Business business,
            Ingredient ingredient,
            StockMovementType type,
            BigDecimal qtyDelta,
            int unitCost,
            String transferGroupId,
            String relatedBusinessId,
            String relatedIngredientId,
            String note,
            Instant createdAt,
            String orderId,
            String actor
    ) {
        StockMovement movement = new StockMovement();
        movement.setBusiness(business);
        movement.setIngredient(ingredient);
        movement.setMovementType(type);
        movement.setQtyDelta(qtyDelta);
        movement.setUnitCost(unitCost);
        movement.setOrderId(orderId);
        movement.setTransferGroupId(transferGroupId);
        movement.setRelatedBusinessId(relatedBusinessId);
        movement.setRelatedIngredientId(relatedIngredientId);
        movement.setNote(note);
        movement.setActor(actor == null ? "merchant" : actor);
        movement.setCreatedAt(createdAt == null ? Instant.now() : createdAt);
        stockMovementRepository.save(movement);
    }

    private Ingredient findOrCreateMatchingIngredient(Business toBusiness, Ingredient source) {
        return ingredientRepository.findByBusiness_IdAndNameIgnoreCase(toBusiness.getId(), source.getName())
                .orElseGet(() -> {
                    Ingredient created = new Ingredient();
                    created.setId(generateIngredientId());
                    created.setBusiness(toBusiness);
                    created.setName(source.getName());
                    created.setUnit(source.getUnit());
                    created.setCategory(source.getCategory());
                    created.setAvgUnitCost(source.getAvgUnitCost());
                    created.setQtyOnHand(BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP));
                    created.setLowStockThreshold(source.getLowStockThreshold());
                    created.setSku(source.getSku());
                    created.setActive(true);
                    created.setCreatedAt(Instant.now());
                    return ingredientRepository.save(created);
                });
    }

    private static String branchLabelOf(Business business) {
        if (business.getBranchLabel() != null && !business.getBranchLabel().isBlank()) {
            return business.getBranchLabel().trim();
        }
        return business.getName();
    }

    private void maybeAlertLowStock(Ingredient ingredient) {
        if (!ingredient.isLowStock()) {
            return;
        }
        String businessId = ingredient.getBusiness().getId();
        Map<String, Object> payload = Map.of(
                "ingredientId", ingredient.getId(),
                "name", ingredient.getName(),
                "qtyOnHand", ingredient.getQtyOnHand(),
                "lowStockThreshold", ingredient.getLowStockThreshold(),
                "unit", ingredient.getUnit()
        );
        outboxService.enqueueRealtime("orders:" + businessId, "INGREDIENT_LOW_STOCK", businessId, payload);
    }

    private void recordBatch(
            Business business,
            Ingredient ingredient,
            BigDecimal qty,
            int unitCost,
            String batchNumber,
            String notes,
            Instant receivedAt
    ) {
        if (qty == null || qty.compareTo(BigDecimal.ZERO) <= 0) return;
        com.scanny.entity.IngredientBatch batch = new com.scanny.entity.IngredientBatch();
        batch.setBusiness(business);
        batch.setIngredient(ingredient);
        batch.setBatchNumber(batchNumber == null ? "" : batchNumber);
        batch.setQtyOriginal(qty.setScale(4, RoundingMode.HALF_UP));
        batch.setQtyRemaining(qty.setScale(4, RoundingMode.HALF_UP));
        batch.setUnitCost(Math.max(0, unitCost));
        batch.setReceivedAt(receivedAt != null ? receivedAt : Instant.now());
        batch.setNotes(notes == null ? "" : notes);
        ingredientBatchRepository.save(batch);
    }

    /**
     * Deduct consumed quantity from active ingredient batches in FEFO order
     * (soonest-expiring first, then oldest received).
     */
    private void deductFromBatchesFefo(String ingredientId, BigDecimal qtyToDeduct) {
        if (qtyToDeduct == null || qtyToDeduct.compareTo(BigDecimal.ZERO) <= 0) return;
        List<com.scanny.entity.IngredientBatch> batches =
                ingredientBatchRepository.findActiveByIngredientFefo(ingredientId);
        BigDecimal remaining = qtyToDeduct;
        for (com.scanny.entity.IngredientBatch batch : batches) {
            if (remaining.compareTo(BigDecimal.ZERO) <= 0) break;
            BigDecimal available = batch.getQtyRemaining();
            if (available == null || available.compareTo(BigDecimal.ZERO) <= 0) continue;
            BigDecimal take = available.min(remaining);
            batch.setQtyRemaining(available.subtract(take).setScale(4, RoundingMode.HALF_UP));
            ingredientBatchRepository.save(batch);
            remaining = remaining.subtract(take);
        }
    }

    private static int computeWeightedAvgCost(
            BigDecimal oldQty,
            int oldCost,
            BigDecimal addedQty,
            int addedCost
    ) {
        if (addedQty == null || addedQty.compareTo(BigDecimal.ZERO) <= 0) {
            return Math.max(0, oldCost);
        }
        BigDecimal effectiveOldQty = (oldQty != null && oldQty.compareTo(BigDecimal.ZERO) > 0)
                ? oldQty
                : BigDecimal.ZERO;
        BigDecimal totalQty = effectiveOldQty.add(addedQty);
        if (totalQty.compareTo(BigDecimal.ZERO) <= 0) {
            return Math.max(0, addedCost);
        }
        BigDecimal totalValue = effectiveOldQty.multiply(BigDecimal.valueOf(Math.max(0, oldCost)))
                .add(addedQty.multiply(BigDecimal.valueOf(Math.max(0, addedCost))));
        return totalValue.divide(totalQty, 0, RoundingMode.HALF_UP).intValue();
    }

    private static String normalizeUnit(String unit) {
        String normalized = unit == null ? "pcs" : unit.trim();
        if (!UNITS.contains(normalized)) {
            throw new ApiException(400,
                    "Unit must be one of: kg, g, L, ml, cl, tbsp, tsp, pcs, portion, "
                            + "bottle, can, crate, pack, case, dozen, bag, bunch, scoop, shot, glass, cup.");
        }
        return normalized;
    }

    private static BigDecimal normalizeQty(BigDecimal qty) {
        if (qty == null) {
            return BigDecimal.ZERO.setScale(4, RoundingMode.HALF_UP);
        }
        return qty.setScale(4, RoundingMode.HALF_UP);
    }

    private static String blankToEmpty(String value) {
        return value == null ? "" : value.trim();
    }

    private static String generateIngredientId() {
        return "ING-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
    }
}
