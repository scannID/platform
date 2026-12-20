package com.scanny.controller;

import com.scanny.dto.RentDtos;
import com.scanny.entity.RentProperty;
import com.scanny.entity.RentTenant;
import com.scanny.entity.RentUnit;
import com.scanny.repository.RentChargeRepository;
import com.scanny.repository.RentDepositLedgerRepository;
import com.scanny.repository.RentPaymentRepository;
import com.scanny.repository.RentPropertyRepository;
import com.scanny.repository.RentTenantRepository;
import com.scanny.repository.RentUnitRepository;
import com.scanny.service.RentAccountService;
import jakarta.validation.Valid;
import java.time.Instant;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.transaction.annotation.Transactional;

/**
 * Admin-console endpoints for the rent/property management module.
 *
 * <p>All paths are under {@code /api/admin/rent/**} which is secured by the
 * Spring SecurityConfig requiring {@code SCOPE_admin} or an admin JWT role.
 *
 * <p>Admins can:
 * <ul>
 *   <li>Create a property-manager company account (KYC) and send attestation email</li>
 *   <li>List all properties across all managers</li>
 *   <li>View detailed stats per property</li>
 *   <li>Update fee configuration (platform fee override, late fee)</li>
 *   <li>See platform-wide rent totals</li>
 * </ul>
 */
@RestController
@RequestMapping("/api/admin/rent")
public class AdminRentController {

    private final RentPropertyRepository propertyRepository;
    private final RentTenantRepository tenantRepository;
    private final RentChargeRepository chargeRepository;
    private final RentUnitRepository unitRepository;
    private final RentAccountService accountService;
    private final RentPaymentRepository paymentRepository;
    private final RentDepositLedgerRepository depositLedgerRepository;

    @Value("${scanny.customer-url:https://scanny.app}")
    private String customerUrl;

    public AdminRentController(
            RentPropertyRepository propertyRepository,
            RentTenantRepository tenantRepository,
            RentChargeRepository chargeRepository,
            RentUnitRepository unitRepository,
            RentAccountService accountService,
            RentPaymentRepository paymentRepository,
            RentDepositLedgerRepository depositLedgerRepository) {
        this.propertyRepository      = propertyRepository;
        this.tenantRepository        = tenantRepository;
        this.chargeRepository        = chargeRepository;
        this.unitRepository          = unitRepository;
        this.accountService          = accountService;
        this.paymentRepository       = paymentRepository;
        this.depositLedgerRepository = depositLedgerRepository;
    }

    // ── Accounting summary ────────────────────────────────────────────────────

    @GetMapping("/accounting")
    @Transactional(readOnly = true)
    public RentAccountingSummary getAccountingSummary() {
        // Cash basis by paidAt (Africa/Kampala) — same definition as property-dashboard "Collected".
        // periodLabel totals under-count prepaid assignments (N months land on one paidAt).
        java.time.ZoneId zone = java.time.ZoneId.of("Africa/Kampala");
        java.time.YearMonth thisYm = java.time.YearMonth.now(zone);
        java.time.YearMonth lastYm = thisYm.minusMonths(1);
        String currentPeriod = thisYm.toString();

        Instant thisFrom = thisYm.atDay(1).atStartOfDay(zone).toInstant();
        Instant thisTo   = thisYm.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant();
        Instant lastFrom = lastYm.atDay(1).atStartOfDay(zone).toInstant();
        Instant lastTo   = lastYm.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant();

        long totalCollectedAllTime = paymentRepository.sumCollectedAllTime()
                + depositLedgerRepository.sumReceivedAllTime();
        long collectedThisMonth    = paymentRepository.sumCollectedBetween(thisFrom, thisTo)
                + depositLedgerRepository.sumReceivedBetween(thisFrom, thisTo);
        long collectedLastMonth    = paymentRepository.sumCollectedBetween(lastFrom, lastTo)
                + depositLedgerRepository.sumReceivedBetween(lastFrom, lastTo);
        long platformCutAllTime    = paymentRepository.sumPlatformCutAllTime()
                + depositLedgerRepository.sumPlatformCutAllTime();
        long platformCutThisMonth  = paymentRepository.sumPlatformCutBetween(thisFrom, thisTo)
                + depositLedgerRepository.sumPlatformCutBetween(thisFrom, thisTo);
        long platformCutLastMonth  = paymentRepository.sumPlatformCutBetween(lastFrom, lastTo)
                + depositLedgerRepository.sumPlatformCutBetween(lastFrom, lastTo);
        long managementCutAllTime  = paymentRepository.sumManagementFeeAllTime()
                + depositLedgerRepository.sumManagementFeeAllTime();
        long managementCutThisMonth = paymentRepository.sumManagementFeeBetween(thisFrom, thisTo)
                + depositLedgerRepository.sumManagementFeeBetween(thisFrom, thisTo);
        long totalPayments         = paymentRepository.countByStatus(com.scanny.model.enums.RentPaymentStatus.Completed);
        long overdueCharges        = chargeRepository.countByStatus(com.scanny.model.enums.RentChargeStatus.OVERDUE);
        long unpaidCharges         = chargeRepository.countByStatus(com.scanny.model.enums.RentChargeStatus.UNPAID);
        long totalProperties       = propertyRepository.count();
        long activeTenants         = tenantRepository.countByActiveTrue();

        Map<String, long[]> depositByProperty = new LinkedHashMap<>();
        for (Object[] dr : depositLedgerRepository.sumReceivedPerProperty()) {
            depositByProperty.put((String) dr[0], new long[]{
                    ((Number) dr[1]).longValue(),
                    ((Number) dr[2]).longValue(),
                    ((Number) dr[3]).longValue()
            });
        }

        Map<String, PropertyRevenue> mergedByProperty = new LinkedHashMap<>();
        for (Object[] r : paymentRepository.sumCollectedPerProperty()) {
            String propId = (String) r[0];
            long[] dep = depositByProperty.remove(propId);
            long collected = ((Number) r[2]).longValue() + (dep != null ? dep[0] : 0L);
            long mgmtCut   = ((Number) r[3]).longValue() + (dep != null ? dep[1] : 0L);
            long platCut   = ((Number) r[4]).longValue() + (dep != null ? dep[2] : 0L);
            mergedByProperty.put(propId, new PropertyRevenue(
                    propId,
                    (String) r[1],
                    collected,
                    mgmtCut,
                    platCut,
                    ((Number) r[5]).doubleValue(),
                    ((Number) r[6]).intValue()));
        }
        // Include properties that only have security deposits received so far (no rent payments yet)
        if (!depositByProperty.isEmpty()) {
            for (RentProperty prop : propertyRepository.findAllById(depositByProperty.keySet())) {
                long[] dep = depositByProperty.get(prop.getId());
                if (dep == null) continue;
                mergedByProperty.put(prop.getId(), new PropertyRevenue(
                        prop.getId(),
                        prop.getName(),
                        dep[0],
                        dep[1],
                        dep[2],
                        prop.getManagementFeePercent(),
                        prop.getPlatformSharePercent()));
            }
        }
        List<PropertyRevenue> perProperty = mergedByProperty.values().stream()
                .sorted(Comparator.comparingLong(PropertyRevenue::totalCollected).reversed())
                .toList();

        return new RentAccountingSummary(
            totalCollectedAllTime, collectedThisMonth, collectedLastMonth,
            platformCutAllTime, platformCutThisMonth, platformCutLastMonth,
            managementCutAllTime, managementCutThisMonth,
            totalPayments, overdueCharges, unpaidCharges,
            totalProperties, activeTenants, currentPeriod, perProperty);
    }

    public record PropertyRevenue(
            String propertyId,
            String propertyName,
            long totalCollected,
            long managementCut,
            long platformCut,
            double managementFeePercent,
            int platformSharePercent
    ) {}

    public record RentAccountingSummary(
        long totalCollectedAllTime,
        long collectedThisMonth,
        long collectedLastMonth,
        long platformCutAllTime,
        long platformCutThisMonth,
        long platformCutLastMonth,
        long managementCutAllTime,
        long managementCutThisMonth,
        long totalPayments,
        long overdueCharges,
        long unpaidCharges,
        long totalProperties,
        long activeTenants,
        String currentPeriod,
        List<PropertyRevenue> perPropertyRevenue
    ) {}

    // ── Platform summary ──────────────────────────────────────────────────────

    /**
     * Returns high-level platform-wide rent stats for the admin overview cards.
     */
    @GetMapping("/summary")
    @Transactional(readOnly = true)
    public AdminRentSummary getSummary() {
        long totalProperties = propertyRepository.count();
        long totalTenants    = tenantRepository.countByActiveTrue();
        long totalUnits      = unitRepository.count();
        long overdueCharges  = chargeRepository.countByStatus(
                com.scanny.model.enums.RentChargeStatus.OVERDUE);
        return new AdminRentSummary(totalProperties, totalTenants, totalUnits, overdueCharges);
    }

    public record AdminRentSummary(
            long totalProperties,
            long activeTenants,
            long totalUnits,
            long overdueCharges
    ) {}

    // ── Create property manager (KYC + attestation email) ─────────────────────

    /**
     * Creates a property-manager company account from the admin console and
     * emails Keycloak attestation (verify email + set password). Same pattern
     * as Add Merchant — the manager logs in later and creates properties.
     */
    @PostMapping("/managers")
    @ResponseStatus(HttpStatus.CREATED)
    public RentDtos.AdminCreateRentManagerResponse createManager(
            @Valid @RequestBody RentDtos.AdminCreateRentManagerRequest request,
            @AuthenticationPrincipal Jwt jwt) {
        return accountService.createByAdmin(request, emailFromJwt(jwt));
    }

    private static String emailFromJwt(Jwt jwt) {
        if (jwt == null) return "admin";
        String email = jwt.getClaimAsString("email");
        if (email != null && !email.isBlank()) {
            return email.trim().toLowerCase(Locale.ROOT);
        }
        String preferred = jwt.getClaimAsString("preferred_username");
        if (preferred != null && preferred.contains("@")) {
            return preferred.trim().toLowerCase(Locale.ROOT);
        }
        return preferred != null && !preferred.isBlank() ? preferred.trim() : "admin";
    }

    // ── Properties list ───────────────────────────────────────────────────────

    /**
     * Paginated list of all properties across all managers.
     * Supports optional {@code search} filter on property name or city.
     */
    @GetMapping("/properties")
    @Transactional(readOnly = true)
    public AdminPropertiesResponse listProperties(
            @RequestParam(defaultValue = "1")  int page,
            @RequestParam(defaultValue = "25") int limit,
            @RequestParam(required = false)    String search,
            @RequestParam(required = false)    String sortBy) {

        int pageIndex = Math.max(0, page - 1);
        int pageSize  = Math.min(100, Math.max(1, limit));

        List<RentProperty> all = propertyRepository
                .findAllWithUnitsForAdmin();

        // Simple in-memory filter — property table is not expected to be huge
        List<RentProperty> filtered = (search == null || search.isBlank())
                ? all
                : all.stream()
                    .filter(p -> p.getName().toLowerCase().contains(search.toLowerCase())
                              || p.getCity().toLowerCase().contains(search.toLowerCase())
                              || p.getOwnerName().toLowerCase().contains(search.toLowerCase()))
                    .toList();

        // Apply sorting if requested
        if (sortBy != null && !sortBy.isBlank()) {
            Comparator<RentProperty> comparator = switch (sortBy.toLowerCase()) {
                case "occupancy" -> Comparator.comparingDouble(this::calculateOccupancyRate).reversed();
                case "payment" -> Comparator.comparingLong(this::countActiveTenants).reversed();
                case "units" -> Comparator.<RentProperty>comparingInt(p -> p.getUnits().size()).reversed();
                default -> Comparator.comparing(RentProperty::getName);
            };
            filtered = filtered.stream().sorted(comparator).toList();
        }

        int total = filtered.size();
        int fromIdx = pageIndex * pageSize;
        int toIdx   = Math.min(fromIdx + pageSize, total);

        List<AdminPropertyRow> rows = (fromIdx >= total)
                ? List.of()
                : filtered.subList(fromIdx, toIdx).stream()
                    .map(this::toAdminRow)
                    .toList();

        return new AdminPropertiesResponse(rows, total, page, pageSize);
    }

    private double calculateOccupancyRate(RentProperty property) {
        int totalUnits = property.getUnits().size();
        if (totalUnits == 0) return 0.0;
        long occupied = property.getUnits().stream()
                .filter(u -> u.getActiveTenant() != null)
                .count();
        return (double) occupied / totalUnits;
    }

    private long countActiveTenants(RentProperty property) {
        return property.getUnits().stream()
                .filter(u -> u.getActiveTenant() != null)
                .count();
    }

    public record AdminPropertiesResponse(
            List<AdminPropertyRow> properties,
            int total,
            int page,
            int limit
    ) {}

    public record AdminPropertyRow(
            String id,
            String name,
            String city,
            String ownerName,
            String ownerMomo,
            String currency,
            String lateFeeType,
            long lateFeeAmount,
            long platformFeeOverride,
            int unitCount,
            int activeTenantCount,
            long overdueCount,
            Instant createdAt
    ) {}

    private AdminPropertyRow toAdminRow(RentProperty p) {
        int units  = p.getUnits() != null ? p.getUnits().size() : 0;
        int active = p.getUnits() != null
                ? (int) p.getUnits().stream().filter(u -> u.getActiveTenant() != null).count()
                : 0;
        long overdue = chargeRepository.countOverdueByPropertyId(p.getId());
        return new AdminPropertyRow(
                p.getId(), p.getName(), p.getCity(),
                p.getOwnerName(), p.getOwnerMomo(), p.getCurrency(),
                p.getLateFeeType(), p.getLateFeeAmount(), p.getPlatformFeeOverride(),
                units, active, overdue, p.getCreatedAt());
    }

    // ── Per-property detail ───────────────────────────────────────────────────

    /**
     * Returns the full dashboard DTO for a single property.
     * Proxies to {@link RentPropertyService#getPropertyDashboard} but bypasses
     * the account-level access check (admin sees everything).
     */
    @GetMapping("/properties/{propertyId}")
    @Transactional(readOnly = true)
    public AdminPropertyDetail getProperty(@PathVariable String propertyId) {
        RentProperty property = propertyRepository.findByIdWithUnitsAndTenantsForAdmin(propertyId)
                .orElseThrow(() -> new com.scanny.exception.ApiException(404, "Property not found"));

        List<RentUnit> units = property.getUnits();
        int totalUnits    = units != null ? units.size() : 0;
        int occupiedUnits = units != null
                ? (int) units.stream().filter(u -> u.getActiveTenant() != null).count()
                : 0;
        long overdueCount = chargeRepository.countOverdueByPropertyId(propertyId);

        List<AdminTenantRow> tenants = (units == null) ? List.of()
                : units.stream()
                    .filter(u -> u.getActiveTenant() != null)
                    .map(u -> {
                        RentTenant t = u.getActiveTenant();
                        return new AdminTenantRow(
                                t.getId(), t.getName(), t.getPhone(), t.getEmail(),
                                u.getUnitNumber(), u.getMonthlyAmount(),
                                t.getMoveInDate() != null ? t.getMoveInDate().toString() : null,
                                t.getLeaseEnd()   != null ? t.getLeaseEnd().toString()   : null,
                                t.isActive());
                    })
                    .toList();

        return new AdminPropertyDetail(
                RentDtos.PropertyResponse.from(property, customerUrl),
                totalUnits, occupiedUnits, overdueCount, tenants);
    }

    public record AdminPropertyDetail(
            RentDtos.PropertyResponse property,
            int totalUnits,
            int occupiedUnits,
            long overdueCount,
            List<AdminTenantRow> tenants
    ) {}

    public record AdminTenantRow(
            String id,
            String name,
            String phone,
            String email,
            String unitNumber,
            long monthlyAmount,
            String moveInDate,
            String leaseEnd,
            boolean active
    ) {}

    // ── Fee configuration ─────────────────────────────────────────────────────

    /**
     * Admin updates the fee settings for a specific property.
     * Does not require the property manager's account — admin access only.
     */
    @PostMapping("/properties/{propertyId}/fees")
    @ResponseStatus(HttpStatus.OK)
    @Transactional
    public RentDtos.PropertyResponse updatePropertyFees(
            @PathVariable String propertyId,
            @Valid @RequestBody UpdateFeesRequest req) {

        RentProperty property = propertyRepository.findById(propertyId)
                .orElseThrow(() -> new com.scanny.exception.ApiException(404, "Property not found"));

        if (req.lateFeeType() != null) {
            String type = req.lateFeeType().toUpperCase();
            if (!type.equals("NONE") && !type.equals("FLAT") && !type.equals("PERCENT")) {
                throw new com.scanny.exception.ApiException(400,
                        "lateFeeType must be NONE, FLAT, or PERCENT");
            }
            property.setLateFeeType(type);
        }
        if (req.lateFeeAmount() != null)       property.setLateFeeAmount(req.lateFeeAmount());
        if (req.platformFeeOverride() != null)  property.setPlatformFeeOverride(req.platformFeeOverride());
        if (req.managementFeePercent() != null) property.setManagementFeePercent(req.managementFeePercent());
        if (req.platformSharePercent() != null && property.getOwnerAccount() != null) {
            property.getOwnerAccount().setCommissionPercent(req.platformSharePercent());
        }
        property.setUpdatedAt(Instant.now());
        return RentDtos.PropertyResponse.from(propertyRepository.save(property), customerUrl);
    }

    public record UpdateFeesRequest(
            /** NONE | FLAT | PERCENT */
            String lateFeeType,
            /** Flat UGX amount or percentage × 100 (500 = 5.00%). */
            Long lateFeeAmount,
            /** Per-property platform fee override in UGX. 0 = use platform default. */
            Long platformFeeOverride,
            /** Manager's management fee percentage of rent collected (0–100). */
            Double managementFeePercent,
            /** Koddly's share (%) of the manager's cut (0–100, saved on owning RentAccount). */
            Integer platformSharePercent
    ) {}
}
