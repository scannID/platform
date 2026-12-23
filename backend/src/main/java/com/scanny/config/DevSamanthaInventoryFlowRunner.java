package com.scanny.config;

import com.scanny.entity.Business;
import com.scanny.entity.CatalogItem;
import com.scanny.entity.Ingredient;
import com.scanny.entity.IngredientBatch;
import com.scanny.entity.PurchaseOrder;
import com.scanny.entity.PurchaseOrderLine;
import com.scanny.entity.Recipe;
import com.scanny.entity.RecipeLine;
import com.scanny.entity.StockMovement;
import com.scanny.entity.Supplier;
import com.scanny.model.enums.ItemKind;
import com.scanny.model.enums.StockMovementType;
import com.scanny.repository.BusinessRepository;
import com.scanny.repository.CatalogItemRepository;
import com.scanny.repository.IngredientBatchRepository;
import com.scanny.repository.IngredientRepository;
import com.scanny.repository.PurchaseOrderRepository;
import com.scanny.repository.RecipeLineRepository;
import com.scanny.repository.RecipeRepository;
import com.scanny.repository.StockMovementRepository;
import com.scanny.repository.SupplierRepository;
import com.scanny.service.UnitConversionService;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Seeds a complete, idempotent end-to-end Inventory -> Recipes -> Catalog flow
 * for Samantha Restaurant ("samantha-restaurant") across all 5 food categories:
 * Meals, Drinks, Bites, Sides, and Desserts.
 */
@Component
@Profile("h2")
@Order(3)
public class DevSamanthaInventoryFlowRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DevSamanthaInventoryFlowRunner.class);
    private static final String BUSINESS_ID = "samantha-restaurant";

    private final BusinessRepository businessRepository;
    private final SupplierRepository supplierRepository;
    private final IngredientRepository ingredientRepository;
    private final StockMovementRepository stockMovementRepository;
    private final PurchaseOrderRepository purchaseOrderRepository;
    private final IngredientBatchRepository batchRepository;
    private final RecipeRepository recipeRepository;
    private final RecipeLineRepository recipeLineRepository;
    private final CatalogItemRepository catalogItemRepository;
    private final UnitConversionService unitConversionService;

    public DevSamanthaInventoryFlowRunner(
            BusinessRepository businessRepository,
            SupplierRepository supplierRepository,
            IngredientRepository ingredientRepository,
            StockMovementRepository stockMovementRepository,
            PurchaseOrderRepository purchaseOrderRepository,
            IngredientBatchRepository batchRepository,
            RecipeRepository recipeRepository,
            RecipeLineRepository recipeLineRepository,
            CatalogItemRepository catalogItemRepository,
            UnitConversionService unitConversionService
    ) {
        this.businessRepository = businessRepository;
        this.supplierRepository = supplierRepository;
        this.ingredientRepository = ingredientRepository;
        this.stockMovementRepository = stockMovementRepository;
        this.purchaseOrderRepository = purchaseOrderRepository;
        this.batchRepository = batchRepository;
        this.recipeRepository = recipeRepository;
        this.recipeLineRepository = recipeLineRepository;
        this.catalogItemRepository = catalogItemRepository;
        this.unitConversionService = unitConversionService;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        Optional<Business> bizOpt = businessRepository.findById(BUSINESS_ID);
        if (bizOpt.isEmpty()) {
            return;
        }
        Business business = bizOpt.get();

        // 1. Custom unit conversion: 1 bottle = 750 ml (for bar cocktails)
        unitConversionService.upsertBusinessPair(BUSINESS_ID, "bottle", "ml", new BigDecimal("750"));

        // 2. Suppliers
        Supplier supMeat = ensureSupplier(
                business, "SUP-SAM-MEAT", "Kampala Fresh Meats & Poultry",
                "David Mukasa", "+256772110220", "orders@kampalafreshmeats.ug",
                "Industrial Area, Kampala", "Next-day chilled delivery before 9 AM."
        );
        Supplier supProduce = ensureSupplier(
                business, "SUP-SAM-PROD", "Nakasero Fresh Produce & Dairy",
                "Grace Namono", "+256701334455", "supply@nakaseroproduce.ug",
                "Nakasero Market, Kampala", "Daily fresh fruit, veg, flour, and dairy."
        );
        Supplier supWines = ensureSupplier(
                business, "SUP-SAM-WINE", "East Africa Wines & Spirits",
                "Brian Kato", "+256782556677", "bar@eawines.ug",
                "Kololo, Kampala", "Standard 750ml wine bottles and spirits."
        );

        // 3. Ingredients (3 intentionally below low-stock threshold for Reorder Alerts)
        Ingredient chicken = ensureIngredient(business, "ING-SAM-CHICK", "Chicken Breast", "kg", "Protein",
                "12", 18000, "3", "15", "12", supMeat.getId(), "SAM-CHK-01");
        Ingredient beef = ensureIngredient(business, "ING-SAM-BEEF", "Beef Chuck", "kg", "Protein",
                "2.5", 22000, "3", "12", "9", supMeat.getId(), "SAM-BEF-01");
        Ingredient rice = ensureIngredient(business, "ING-SAM-RICE", "Basmati Rice", "kg", "Dry Goods",
                "20", 7500, "5", "25", "20", supProduce.getId(), "SAM-RIC-01");
        Ingredient potatoes = ensureIngredient(business, "ING-SAM-POTATO", "Irish Potatoes", "kg", "Produce",
                "25", 3000, "6", "30", "24", supProduce.getId(), "SAM-POT-01");
        Ingredient flour = ensureIngredient(business, "ING-SAM-FLOUR", "Wheat Flour", "kg", "Dry Goods",
                "15", 4500, "4", "20", "16", supProduce.getId(), "SAM-FLR-01");
        Ingredient oil = ensureIngredient(business, "ING-SAM-OIL", "Cooking Oil", "L", "Dry Goods",
                "1.8", 9500, "2", "10", "8", supProduce.getId(), "SAM-OIL-01");
        Ingredient veg = ensureIngredient(business, "ING-SAM-VEG", "Mixed Vegetables", "kg", "Produce",
                "10", 5000, "3", "12", "9", supProduce.getId(), "SAM-VEG-01");
        Ingredient oranges = ensureIngredient(business, "ING-SAM-ORANGE", "Fresh Oranges", "pcs", "Produce",
                "30", 1000, "8", "40", "32", supProduce.getId(), "SAM-ORG-01");
        Ingredient passion = ensureIngredient(business, "ING-SAM-PASSION", "Passion Fruits", "kg", "Produce",
                "8", 8000, "2", "10", "8", supProduce.getId(), "SAM-PAS-01");
        Ingredient sugar = ensureIngredient(business, "ING-SAM-SUGAR", "White Sugar", "kg", "Dry Goods",
                "10", 4800, "2", "12", "10", supProduce.getId(), "SAM-SUG-01");
        Ingredient chocolate = ensureIngredient(business, "ING-SAM-CHOCO", "Dark Chocolate", "kg", "Bakery",
                "4", 35000, "1", "5", "4", supProduce.getId(), "SAM-CHC-01");
        Ingredient butter = ensureIngredient(business, "ING-SAM-BUTTER", "Salted Butter", "kg", "Dairy",
                "3", 28000, "1", "4", "3", supProduce.getId(), "SAM-BUT-01");
        Ingredient eggs = ensureIngredient(business, "ING-SAM-EGGS", "Farm Eggs", "pcs", "Dairy",
                "60", 600, "15", "90", "75", supProduce.getId(), "SAM-EGG-01");
        Ingredient jpChenet = ensureIngredient(business, "ING-SAM-JPCHENET", "JP Chenet Rosé", "bottle", "Bar",
                "8", 45000, "2", "12", "10", supWines.getId(), "SAM-JPC-750");
        Ingredient perdeberg = ensureIngredient(business, "ING-SAM-PERDEBERG", "Perdeberg Wine", "bottle", "Bar",
                "1.5", 48000, "2", "10", "8", supWines.getId(), "SAM-PDB-750");
        Ingredient marinade = ensureIngredient(business, "ING-SAM-SAUCE", "House Grill Marinade", "L", "Prep",
                "4", 12000, "1", "6", "5", null, "SAM-PREP-01");

        // 4. Purchase Orders & Batches (1 RECEIVED with batches + 1 SENT awaiting receive)
        ensureSamplePurchaseOrders(business, supWines, supMeat, jpChenet, perdeberg, beef, chicken);

        // 5. Recipes (1 prep batch + 9 menu recipes across all 5 categories)
        ensureRecipe(business, "RCP-SAM-MARINADE", "House Grill Marinade (Prep)",
                "5L kitchen prep batch used on grilled chicken and wings.",
                new BigDecimal("5"), marinade.getId(), List.of(
                        new LineSpec(oil, "1.5", "L"),
                        new LineSpec(veg, "1", "kg"),
                        new LineSpec(oranges, "6", "pcs")
                ));

        Recipe rcpGrillChick = ensureRecipe(business, "RCP-SAM-GRILLCHICK", "Grilled Chicken",
                "Half grilled chicken with fries, house marinade, and side salad.",
                BigDecimal.ONE, null, List.of(
                        new LineSpec(chicken, "350", "g"),
                        new LineSpec(potatoes, "250", "g"),
                        new LineSpec(marinade, "50", "ml"),
                        new LineSpec(veg, "100", "g")
                ));

        Recipe rcpBeefStew = ensureRecipe(business, "RCP-SAM-BEEFSTEW", "Beef Stew & Rice",
                "Slow-cooked Ugandan beef stew served over fragrant basmati rice.",
                BigDecimal.ONE, null, List.of(
                        new LineSpec(beef, "250", "g"),
                        new LineSpec(rice, "200", "g"),
                        new LineSpec(veg, "120", "g"),
                        new LineSpec(oil, "30", "ml")
                ));

        Recipe rcpPinkPussy = ensureRecipe(business, "RCP-SAM-PINKPUSSY", "Pink Pussy Cocktail",
                "100ml JP Chenet, 100ml Perdeberg wine, and 1/4 fresh orange.",
                BigDecimal.ONE, null, List.of(
                        new LineSpec(jpChenet, "100", "ml"),
                        new LineSpec(perdeberg, "100", "ml"),
                        new LineSpec(oranges, "0.25", "pcs")
                ));

        Recipe rcpPassion = ensureRecipe(business, "RCP-SAM-PASSION", "Fresh Passion Juice",
                "Freshly blended Ugandan passion fruit juice lightly sweetened.",
                BigDecimal.ONE, null, List.of(
                        new LineSpec(passion, "250", "g"),
                        new LineSpec(sugar, "30", "g")
                ));

        Recipe rcpSamosa = ensureRecipe(business, "RCP-SAM-SAMOSA", "Vegetable Samosa (4pc)",
                "Four crispy golden pastry samosas filled with spiced vegetables.",
                BigDecimal.ONE, null, List.of(
                        new LineSpec(flour, "120", "g"),
                        new LineSpec(veg, "150", "g"),
                        new LineSpec(oil, "60", "ml")
                ));

        Recipe rcpWings = ensureRecipe(business, "RCP-SAM-WINGS", "Crispy Chicken Bites",
                "Bite-sized marinated chicken glazed with house grill sauce.",
                BigDecimal.ONE, null, List.of(
                        new LineSpec(chicken, "200", "g"),
                        new LineSpec(flour, "50", "g"),
                        new LineSpec(oil, "60", "ml"),
                        new LineSpec(marinade, "40", "ml")
                ));

        Recipe rcpChapati = ensureRecipe(business, "RCP-SAM-CHAPATI", "Chapati",
                "Soft pan-griddled East African flatbread.",
                BigDecimal.ONE, null, List.of(
                        new LineSpec(flour, "120", "g"),
                        new LineSpec(oil, "20", "ml")
                ));

        Recipe rcpFries = ensureRecipe(business, "RCP-SAM-FRIES", "Golden Masala Fries",
                "Crispy hand-cut Irish potato fries tossed in house spice.",
                BigDecimal.ONE, null, List.of(
                        new LineSpec(potatoes, "300", "g"),
                        new LineSpec(oil, "50", "ml")
                ));

        Recipe rcpLavaCake = ensureRecipe(business, "RCP-SAM-LAVACAKE", "Chocolate Lava Cake",
                "Warm molten dark chocolate cake baked to order.",
                BigDecimal.ONE, null, List.of(
                        new LineSpec(chocolate, "80", "g"),
                        new LineSpec(butter, "50", "g"),
                        new LineSpec(flour, "60", "g"),
                        new LineSpec(sugar, "50", "g"),
                        new LineSpec(eggs, "2", "pcs")
                ));

        // 6. Link / seed Catalog items across all 5 categories
        ensureCatalogItemWithRecipe(business, "samantha-restaurant-3", "Grilled Chicken", "Meals", 22000,
                "Half chicken with fries and salad.", rcpGrillChick);
        ensureCatalogItemWithRecipe(business, "samantha-restaurant-4", "Beef Stew & Rice", "Meals", 18000,
                "Slow-cooked beef stew with steamed rice.", rcpBeefStew);

        ensureCatalogItemWithRecipe(business, "sam-cat-pink-pussy", "Pink Pussy", "Drinks", 25000,
                "Chilled JP Chenet and Perdeberg wine with a fresh quarter orange. Light, fruity, easy to sip.",
                rcpPinkPussy);
        ensureCatalogItemWithRecipe(business, "sam-cat-passion-juice", "Fresh Passion Juice", "Drinks", 8000,
                "Chilled freshly blended Ugandan passion fruit juice.", rcpPassion);

        ensureCatalogItemWithRecipe(business, "samantha-restaurant-5", "Vegetable Samosa (4pc)", "Bites", 8000,
                "Crispy samosas with chutney.", rcpSamosa);
        ensureCatalogItemWithRecipe(business, "sam-cat-chicken-bites", "Crispy Chicken Bites", "Bites", 15000,
                "Marinated crispy chicken bites served with house sauce.", rcpWings);

        ensureCatalogItemWithRecipe(business, "samantha-restaurant-6", "Chapati", "Sides", 3000,
                "Fresh flatbread.", rcpChapati);
        ensureCatalogItemWithRecipe(business, "sam-cat-masala-fries", "Golden Masala Fries", "Sides", 9000,
                "Hand-cut crispy Irish potato fries tossed in masala spice.", rcpFries);

        ensureCatalogItemWithRecipe(business, "sam-cat-lava-cake", "Chocolate Lava Cake", "Desserts", 14000,
                "Warm molten dark chocolate cake with rich cocoa center.", rcpLavaCake);

        log.info("Samantha Restaurant end-to-end inventory/recipe/catalog seed verified.");
    }

    private Supplier ensureSupplier(
            Business business, String id, String name, String contact,
            String phone, String email, String address, String notes
    ) {
        return supplierRepository.findById(id).orElseGet(() -> {
            Supplier s = new Supplier();
            s.setId(id);
            s.setBusiness(business);
            s.setName(name);
            s.setContactName(contact);
            s.setPhone(phone);
            s.setEmail(email);
            s.setAddress(address);
            s.setNotes(notes);
            s.setActive(true);
            return supplierRepository.save(s);
        });
    }

    private Ingredient ensureIngredient(
            Business business, String id, String name, String unit, String category,
            String qty, int avgCost, String lowThreshold, String parLevel, String reorderQty,
            String supplierId, String sku
    ) {
        Optional<Ingredient> existing = ingredientRepository.findById(id);
        if (existing.isPresent()) {
            return existing.get();
        }
        Optional<Ingredient> byName = ingredientRepository.findByBusiness_IdAndNameIgnoreCase(business.getId(), name);
        if (byName.isPresent()) {
            return byName.get();
        }
        Ingredient ing = new Ingredient();
        ing.setId(id);
        ing.setBusiness(business);
        ing.setName(name);
        ing.setUnit(unit);
        ing.setCategory(category);
        ing.setQtyOnHand(new BigDecimal(qty));
        ing.setAvgUnitCost(avgCost);
        ing.setLowStockThreshold(new BigDecimal(lowThreshold));
        ing.setParLevel(new BigDecimal(parLevel));
        ing.setReorderQty(new BigDecimal(reorderQty));
        ing.setSupplierId(supplierId);
        ing.setSku(sku);
        ing.setActive(true);
        Ingredient saved = ingredientRepository.save(ing);

        StockMovement mv = new StockMovement();
        mv.setBusiness(business);
        mv.setIngredient(saved);
        mv.setMovementType(StockMovementType.RECEIVE);
        mv.setQtyDelta(new BigDecimal(qty));
        mv.setUnitCost(avgCost);
        mv.setNote("Opening stock seed");
        mv.setActor("system");
        stockMovementRepository.save(mv);
        return saved;
    }

    private void ensureSamplePurchaseOrders(
            Business business,
            Supplier supWines,
            Supplier supMeat,
            Ingredient jpChenet,
            Ingredient perdeberg,
            Ingredient beef,
            Ingredient chicken
    ) {
        if (purchaseOrderRepository.findById("PO-SAM-0001").isEmpty()) {
            PurchaseOrder po1 = new PurchaseOrder();
            po1.setId("PO-SAM-0001");
            po1.setBusiness(business);
            po1.setSupplier(supWines);
            po1.setSupplierName(supWines.getName());
            po1.setStatus("RECEIVED");
            po1.setReference("INV-EAW-2026-01");
            po1.setNotes("Initial bar wine stock delivery");
            po1.setSentAt(Instant.now().minus(3, ChronoUnit.DAYS));
            po1.setReceivedAt(Instant.now().minus(2, ChronoUnit.DAYS));

            PurchaseOrderLine l1 = new PurchaseOrderLine();
            l1.setPurchaseOrder(po1);
            l1.setIngredient(jpChenet);
            l1.setIngredientName(jpChenet.getName());
            l1.setUnit(jpChenet.getUnit());
            l1.setQtyOrdered(new BigDecimal("8"));
            l1.setQtyReceived(new BigDecimal("8"));
            l1.setUnitCost(45000);
            l1.recalcTotal();

            PurchaseOrderLine l2 = new PurchaseOrderLine();
            l2.setPurchaseOrder(po1);
            l2.setIngredient(perdeberg);
            l2.setIngredientName(perdeberg.getName());
            l2.setUnit(perdeberg.getUnit());
            l2.setQtyOrdered(new BigDecimal("6"));
            l2.setQtyReceived(new BigDecimal("6"));
            l2.setUnitCost(48000);
            l2.recalcTotal();

            po1.setLines(List.of(l1, l2));
            po1.setTotalCost(l1.getLineTotal() + l2.getLineTotal());
            purchaseOrderRepository.save(po1);

            // Seed batches so Batches & Expiry tab has live data (including one expiring in 4 days)
            IngredientBatch b1 = new IngredientBatch();
            b1.setBusiness(business);
            b1.setIngredient(jpChenet);
            b1.setBatchNumber("JPC-2026-A");
            b1.setQtyOriginal(new BigDecimal("8"));
            b1.setQtyRemaining(new BigDecimal("8"));
            b1.setUnitCost(45000);
            b1.setExpiryDate(LocalDate.now().plusDays(180));
            b1.setPoId(po1.getId());
            batchRepository.save(b1);

            IngredientBatch b2 = new IngredientBatch();
            b2.setBusiness(business);
            b2.setIngredient(chicken);
            b2.setBatchNumber("CHK-FRESH-01");
            b2.setQtyOriginal(new BigDecimal("12"));
            b2.setQtyRemaining(new BigDecimal("12"));
            b2.setUnitCost(18000);
            b2.setExpiryDate(LocalDate.now().plusDays(4)); // Expiring soon!
            batchRepository.save(b2);
        }

        if (purchaseOrderRepository.findById("PO-SAM-0002").isEmpty()) {
            PurchaseOrder po2 = new PurchaseOrder();
            po2.setId("PO-SAM-0002");
            po2.setBusiness(business);
            po2.setSupplier(supMeat);
            po2.setSupplierName(supMeat.getName());
            po2.setStatus("SENT");
            po2.setReference("INV-KFM-2026-02");
            po2.setNotes("Restock low beef chuck — ready to receive on delivery");
            po2.setSentAt(Instant.now().minus(4, ChronoUnit.HOURS));

            PurchaseOrderLine l1 = new PurchaseOrderLine();
            l1.setPurchaseOrder(po2);
            l1.setIngredient(beef);
            l1.setIngredientName(beef.getName());
            l1.setUnit(beef.getUnit());
            l1.setQtyOrdered(new BigDecimal("9"));
            l1.setQtyReceived(BigDecimal.ZERO);
            l1.setUnitCost(22000);
            l1.recalcTotal();

            po2.setLines(List.of(l1));
            po2.setTotalCost(l1.getLineTotal());
            purchaseOrderRepository.save(po2);
        }
    }

    private Recipe ensureRecipe(
            Business business, String id, String name, String description,
            BigDecimal yieldPortions, String outputIngredientId, List<LineSpec> specs
    ) {
        Optional<Recipe> existing = recipeRepository.findById(id);
        if (existing.isPresent()) {
            return existing.get();
        }
        Recipe recipe = new Recipe();
        recipe.setId(id);
        recipe.setBusiness(business);
        recipe.setName(name);
        recipe.setDescription(description);
        recipe.setYieldPortions(yieldPortions);
        recipe.setOutputIngredientId(outputIngredientId);
        recipe.setActive(true);
        Recipe saved = recipeRepository.save(recipe);

        Instant now = Instant.now();
        for (LineSpec spec : specs) {
            RecipeLine line = new RecipeLine();
            line.setRecipe(saved);
            line.setIngredient(spec.ingredient());
            line.setQtyPerSale(new BigDecimal(spec.qty()));
            line.setLineUnit(spec.unit());
            line.setEffectiveFrom(now);
            line.setRecipeVersion(1);
            recipeLineRepository.save(line);
        }
        return saved;
    }

    private void ensureCatalogItemWithRecipe(
            Business business, String id, String name, String category,
            int price, String description, Recipe recipe
    ) {
        Optional<CatalogItem> byId = catalogItemRepository.findById(id);
        if (byId.isPresent()) {
            CatalogItem item = byId.get();
            if (item.getRecipeId() == null || item.getRecipeId().isBlank()) {
                item.setRecipeId(recipe.getId());
                item.setAssumedProductionCost(null);
                catalogItemRepository.save(item);
            }
            return;
        }
        // Also match by name if already seeded under another ID
        List<CatalogItem> all = catalogItemRepository.findByBusiness_IdOrderByNameAsc(business.getId());
        for (CatalogItem item : all) {
            if (item.getName() != null && item.getName().equalsIgnoreCase(name)) {
                if (item.getRecipeId() == null || item.getRecipeId().isBlank()) {
                    item.setRecipeId(recipe.getId());
                    item.setAssumedProductionCost(null);
                    catalogItemRepository.save(item);
                }
                return;
            }
        }
        CatalogItem item = new CatalogItem();
        item.setId(id);
        item.setBusiness(business);
        item.setName(name);
        item.setCategory(category);
        item.setPrice(price);
        item.setDescription(description);
        item.setAvailable(true);
        item.setItemKind(ItemKind.FOOD);
        item.setRecipeId(recipe.getId());
        item.setAssumedProductionCost(null);
        catalogItemRepository.save(item);
    }

    private record LineSpec(Ingredient ingredient, String qty, String unit) {}
}
