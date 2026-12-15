package com.scanny.service;

import com.scanny.entity.UnitConversion;
import com.scanny.exception.ApiException;
import com.scanny.repository.UnitConversionRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Unit conversion for inventory recipe lines.
 *
 * Lookup order:
 *   1. DB row with matching business_id  (merchant-specific, e.g. "1 bird = 6 pcs")
 *   2. DB row with business_id IS NULL   (global built-in: kg/g, L/ml)
 *   3. Static fallback map               (safety net if DB is unreachable)
 *
 * This allows each business to define their own conversions for ingredients
 * that cross unit families — e.g. buying live birds in "pcs" and stocking
 * dressed meat in "kg" — without changing the global defaults.
 *
 * Adding a custom conversion (SQL example):
 *   INSERT INTO unit_conversions (business_id, from_unit, to_unit, factor)
 *   VALUES ('BIZ-123', 'bird', 'pcs', 6);   -- 1 bird → 6 pieces
 *   INSERT INTO unit_conversions (business_id, from_unit, to_unit, factor)
 *   VALUES ('BIZ-123', 'pcs', 'bird', 0.1667);
 *
 * Merchants can also set conversions inline when assigning recipes
 * (e.g. matooke stocked as bunch, recipe uses pcs: 1 bunch = 25 pcs).
 */
@Service
public class UnitConversionService {

    // Static fallback — used when DB is unavailable or for same-family core units.
    private static final Map<String, BigDecimal> STATIC_FACTORS = buildStaticFactors();

    private static final Set<String> MASS_UNITS = Set.of("kg", "g");
    private static final Set<String> VOLUME_UNITS = Set.of("L", "ml", "cl", "tbsp", "tsp");
    private static final Set<String> COUNT_UNITS = Set.of(
            "pcs", "portion", "bottle", "can", "crate", "pack", "case",
            "dozen", "bag", "bunch", "scoop", "shot", "glass", "cup"
    );

    private static Map<String, BigDecimal> buildStaticFactors() {
        Map<String, BigDecimal> m = new HashMap<>();
        m.put("kg:g", new BigDecimal("1000"));
        m.put("g:kg", new BigDecimal("0.001"));
        m.put("L:ml", new BigDecimal("1000"));
        m.put("ml:L", new BigDecimal("0.001"));
        m.put("L:cl", new BigDecimal("100"));
        m.put("cl:L", new BigDecimal("0.01"));
        m.put("ml:cl", new BigDecimal("0.1"));
        m.put("cl:ml", new BigDecimal("10"));
        m.put("tbsp:ml", new BigDecimal("15"));
        m.put("ml:tbsp", new BigDecimal("0.06666667"));
        m.put("tsp:ml", new BigDecimal("5"));
        m.put("ml:tsp", new BigDecimal("0.2"));
        m.put("tbsp:tsp", new BigDecimal("3"));
        m.put("tsp:tbsp", new BigDecimal("0.33333333"));
        m.put("L:tbsp", new BigDecimal("66.66666667"));
        m.put("tbsp:L", new BigDecimal("0.015"));
        m.put("L:tsp", new BigDecimal("200"));
        m.put("tsp:L", new BigDecimal("0.005"));
        m.put("cl:tbsp", new BigDecimal("6.66666667"));
        m.put("tbsp:cl", new BigDecimal("0.15"));
        m.put("cl:tsp", new BigDecimal("20"));
        m.put("tsp:cl", new BigDecimal("0.05"));
        m.put("dozen:pcs", new BigDecimal("12"));
        m.put("pcs:dozen", new BigDecimal("0.08333333"));
        return Map.copyOf(m);
    }

    private final UnitConversionRepository conversionRepository;

    public UnitConversionService(UnitConversionRepository conversionRepository) {
        this.conversionRepository = conversionRepository;
    }

    // ── Public API ────────────────────────────────────────────────────────────

    /**
     * Convert {@code qty} from {@code fromUnit} to {@code toUnit}.
     * Business-specific conversions take precedence over global ones.
     * Throws ApiException(400) if no conversion is found.
     */
    public BigDecimal convert(BigDecimal qty, String fromUnit, String toUnit, String businessId) {
        if (fromUnit == null || toUnit == null) {
            throw new ApiException(400, "Unit must not be null.");
        }
        if (fromUnit.equalsIgnoreCase(toUnit)) {
            return qty;
        }
        BigDecimal factor = resolveFactor(fromUnit.trim(), toUnit.trim(), businessId);
        if (factor == null) {
            throw new ApiException(400,
                "No unit conversion defined from '" + fromUnit + "' to '" + toUnit + "'. " +
                "Add a custom conversion in Inventory settings.");
        }
        return qty.multiply(factor).setScale(8, RoundingMode.HALF_UP);
    }

    /** Overload without businessId — uses global conversions only. */
    public BigDecimal convert(BigDecimal qty, String fromUnit, String toUnit) {
        return convert(qty, fromUnit, toUnit, null);
    }

    /**
     * Validates that two units can be converted.
     * First checks the DB for a conversion row (either business-specific or global).
     * Then falls back to same-family check for the 6 built-in units.
     * If neither applies, throws ApiException(400).
     */
    public void validateCompatible(String fromUnit, String toUnit, String businessId) {
        if (fromUnit == null || fromUnit.isBlank() || fromUnit.equalsIgnoreCase(toUnit)) {
            return;
        }
        String fu = fromUnit.trim();
        String tu = toUnit.trim();

        // Check DB first — if a conversion row exists, it's compatible by definition.
        BigDecimal factor = resolveFactor(fu, tu, businessId);
        if (factor != null) return;

        // Same-family check for the 6 built-in units.
        if (sameFamilyBuiltin(fu, tu)) return;

        throw new ApiException(400,
            "No conversion defined from '" + fu + "' to '" + tu + "'. "
            + "In the recipe, set how many '" + fu + "' equal 1 '" + tu + "' "
            + "(e.g. matooke: 1 bunch = 25 pcs), or use the same unit as stock.");
    }

    /** Overload without businessId. */
    public void validateCompatible(String fromUnit, String toUnit) {
        validateCompatible(fromUnit, toUnit, null);
    }

    /**
     * Convert recipe line qty (in lineUnit) to the ingredient's stocked unit.
     * Used at consume time and cost estimation.
     */
    public BigDecimal toIngredientUnit(BigDecimal lineQty, String lineUnit,
            String ingredientUnit, String businessId) {
        if (lineUnit == null || lineUnit.isBlank() ||
                lineUnit.equalsIgnoreCase(ingredientUnit)) {
            return lineQty;
        }
        return convert(lineQty, lineUnit, ingredientUnit, businessId);
    }

    /** Overload without businessId. */
    public BigDecimal toIngredientUnit(BigDecimal lineQty, String lineUnit, String ingredientUnit) {
        return toIngredientUnit(lineQty, lineUnit, ingredientUnit, null);
    }

    /** Estimate cost of lineQty (in lineUnit) against avgUnitCost (per ingredientUnit). */
    public int estimateCost(BigDecimal lineQty, String lineUnit,
            String ingredientUnit, int avgUnitCost, String businessId) {
        BigDecimal converted = toIngredientUnit(lineQty, lineUnit, ingredientUnit, businessId);
        return converted.multiply(BigDecimal.valueOf(avgUnitCost))
            .setScale(0, RoundingMode.HALF_UP).intValue();
    }

    /** Overload without businessId. */
    public int estimateCost(BigDecimal lineQty, String lineUnit,
            String ingredientUnit, int avgUnitCost) {
        return estimateCost(lineQty, lineUnit, ingredientUnit, avgUnitCost, null);
    }

    /** Public factor lookup (null when undefined). */
    public BigDecimal findFactor(String fromUnit, String toUnit, String businessId) {
        if (fromUnit == null || toUnit == null) return null;
        if (fromUnit.equalsIgnoreCase(toUnit)) return BigDecimal.ONE;
        return resolveFactor(fromUnit.trim(), toUnit.trim(), businessId);
    }

    /**
     * Upsert a business-specific pair: {@code 1 fromUnit = factor toUnit},
     * and the inverse {@code 1 toUnit = 1/factor fromUnit}.
     * Example: fromUnit=bunch, toUnit=pcs, factor=25 → 1 bunch = 25 pcs.
     */
    @Transactional
    public void upsertBusinessPair(String businessId, String fromUnit, String toUnit, BigDecimal factor) {
        if (businessId == null || businessId.isBlank()) {
            throw new ApiException(400, "businessId is required for custom conversions.");
        }
        if (fromUnit == null || toUnit == null || fromUnit.isBlank() || toUnit.isBlank()) {
            throw new ApiException(400, "Both units are required.");
        }
        String from = fromUnit.trim();
        String to = toUnit.trim();
        if (from.equalsIgnoreCase(to)) return;
        if (factor == null || factor.compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(400, "Conversion factor must be greater than zero.");
        }
        BigDecimal forward = factor.setScale(8, RoundingMode.HALF_UP);
        BigDecimal inverse = BigDecimal.ONE.divide(forward, 8, RoundingMode.HALF_UP);
        saveBusinessRow(businessId, from, to, forward);
        saveBusinessRow(businessId, to, from, inverse);
    }

    private void saveBusinessRow(String businessId, String fromUnit, String toUnit, BigDecimal factor) {
        UnitConversion row = conversionRepository
                .findByBusinessIdAndFromUnitAndToUnit(businessId, fromUnit, toUnit)
                .orElseGet(UnitConversion::new);
        row.setBusinessId(businessId);
        row.setFromUnit(fromUnit);
        row.setToUnit(toUnit);
        row.setFactor(factor);
        conversionRepository.save(row);
    }

    public List<UnitConversion> listForBusiness(String businessId) {
        return conversionRepository.findAllForBusiness(businessId != null ? businessId : "");
    }

    // ── Internal ──────────────────────────────────────────────────────────────

    /**
     * Resolves a conversion factor:
     *   1. Business-specific DB row (exact business match)
     *   2. Global DB row (business_id IS NULL)
     *   3. Static fallback map
     * Returns null if no factor found.
     */
    private BigDecimal resolveFactor(String fromUnit, String toUnit, String businessId) {
        // DB lookup — returns business-specific first, global second
        try {
            List<com.scanny.entity.UnitConversion> rows =
                conversionRepository.findForPair(fromUnit, toUnit,
                    businessId != null ? businessId : "");
            if (!rows.isEmpty()) {
                return rows.get(0).getFactor();
            }
        } catch (Exception ignored) {
            // DB unavailable — fall through to static map
        }

        // Static fallback
        return STATIC_FACTORS.get(fromUnit + ":" + toUnit);
    }

    private boolean sameFamilyBuiltin(String fu, String tu) {
        if (MASS_UNITS.contains(fu) && MASS_UNITS.contains(tu)) return true;
        if (VOLUME_UNITS.contains(fu) && VOLUME_UNITS.contains(tu)) return true;
        // Count/pack units only match themselves, except dozen ↔ pcs.
        if (COUNT_UNITS.contains(fu) && COUNT_UNITS.contains(tu)) {
            if (fu.equalsIgnoreCase(tu)) return true;
            boolean dozenPcs =
                    (fu.equalsIgnoreCase("dozen") && tu.equalsIgnoreCase("pcs")) ||
                    (fu.equalsIgnoreCase("pcs") && tu.equalsIgnoreCase("dozen"));
            return dozenPcs;
        }
        return false;
    }
}
