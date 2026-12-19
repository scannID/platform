package com.scanny.controller;

import com.scanny.dto.PropertyBroadcastDtos;
import com.scanny.dto.RentDtos;
import com.scanny.entity.RentAccount;
import com.scanny.entity.RentCharge;
import com.scanny.entity.RentProperty;
import com.scanny.entity.RentUnit;
import com.scanny.exception.ApiException;
import com.scanny.model.enums.RentChargeStatus;
import com.scanny.repository.RentChargeRepository;
import com.scanny.repository.RentPaymentRepository;
import com.scanny.repository.RentUnitRepository;
import com.scanny.service.LeaseService;
import com.scanny.service.PropertyBroadcastService;
import com.scanny.service.RentAccountService;
import com.scanny.service.RentAccountingService;
import com.scanny.service.RentChargeService;
import com.scanny.service.RentMaintenanceService;
import com.scanny.service.RentOpsService;
import com.scanny.service.RentPropertyService;
import com.scanny.service.RentQrService;
import com.scanny.service.RentReportService;
import com.scanny.service.RentTenantScreeningService;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.io.IOException;
import java.io.PrintWriter;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Authenticated rent dashboard API.
 *
 * <p>Supports two authentication modes — the endpoint signature accepts both on
 * every request and the private {@link #resolveAccount} helper picks the right one:
 * <ol>
 *   <li><strong>Keycloak JWT</strong> (preferred) — Bearer token with the
 *       {@code RENT_MANAGER} realm role, injected by Spring as an
 *       {@code @AuthenticationPrincipal Jwt}.</li>
 *   <li><strong>Legacy access key</strong> — the {@code X-Rent-Access-Key} header
 *       ("RAK-XXXXXXXX") that was the original credential.  Kept for backward
 *       compatibility; the header is optional ({@code required = false}).</li>
 * </ol>
 *
 * <p>Primary path is {@code /api/rent/dashboard/**} (requires {@code RENT_MANAGER}
 * or legacy {@code X-Rent-Access-Key} via {@code RentAccessKeyAuthFilter}).
 * The old {@code /api/public/rent/dashboard/**} alias is kept for compatibility
 * but is no longer {@code permitAll}.
 */
@RestController
@RequestMapping({"/api/rent/dashboard", "/api/public/rent/dashboard"})
public class RentDashboardController {

    private static final String ACCESS_KEY_HEADER = "X-Rent-Access-Key";

    private final RentAccountService accountService;
    private final RentPropertyService propertyService;
    private final RentChargeService chargeService;
    private final LeaseService leaseService;
    private final RentUnitRepository unitRepository;
    private final RentChargeRepository chargeRepository;
    private final RentPaymentRepository paymentRepository;
    private final RentQrService rentQrService;
    private final RentMaintenanceService maintenanceService;
    private final RentReportService reportService;
    private final RentOpsService opsService;
    private final PropertyBroadcastService broadcastService;
    private final RentAccountingService accountingService;
    private final RentTenantScreeningService tenantScreeningService;

    @Value("${scanny.customer-url}")
    private String customerUrl;

    public RentDashboardController(
            RentAccountService accountService,
            RentPropertyService propertyService,
            RentChargeService chargeService,
            LeaseService leaseService,
            RentUnitRepository unitRepository,
            RentChargeRepository chargeRepository,
            RentPaymentRepository paymentRepository,
            RentQrService rentQrService,
            RentMaintenanceService maintenanceService,
            RentReportService reportService,
            RentOpsService opsService,
            PropertyBroadcastService broadcastService,
            RentAccountingService accountingService,
            RentTenantScreeningService tenantScreeningService) {
        this.accountService = accountService;
        this.propertyService = propertyService;
        this.chargeService = chargeService;
        this.leaseService = leaseService;
        this.unitRepository = unitRepository;
        this.chargeRepository = chargeRepository;
        this.paymentRepository = paymentRepository;
        this.rentQrService = rentQrService;
        this.maintenanceService = maintenanceService;
        this.reportService = reportService;
        this.opsService = opsService;
        this.broadcastService = broadcastService;
        this.accountingService = accountingService;
        this.tenantScreeningService = tenantScreeningService;
    }

    // ── Auth resolution ───────────────────────────────────────────────────────

    /**
     * Resolves the calling {@link RentAccount} from either:
     * <ul>
     *   <li>A Keycloak JWT with the {@code RENT_MANAGER} role (preferred), or</li>
     *   <li>The legacy {@code X-Rent-Access-Key} header.</li>
     * </ul>
     * Throws {@link ApiException} 401 if neither is present or valid.
     */
    private RentAccount resolveAccount(Jwt jwt, String accessKey) {
        // JWT path — Keycloak-authenticated users
        if (jwt != null) {
            return accountService.handleLogin(jwt);
        }
        // Filter-authenticated legacy key (principal is RentAccount)
        var auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof RentAccount account) {
            return account;
        }
        // Legacy key path (header still accepted when filter did not run)
        if (accessKey != null && !accessKey.isBlank()) {
            return accountService.requireByAccessKey(accessKey);
        }
        throw new ApiException(401, "Authentication required: provide a Bearer token or X-Rent-Access-Key header");
    }

    // ── Account ───────────────────────────────────────────────────────────────

    @GetMapping("/me")
    public RentDtos.AccountResponse getMe(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey) {
        return RentDtos.AccountResponse.from(resolveAccount(jwt, accessKey));
    }

    // ── Portfolio ─────────────────────────────────────────────────────────────

    @GetMapping("/portfolio")
    public List<RentDtos.PortfolioEntry> getPortfolio(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String filter) {
        RentAccount account = resolveAccount(jwt, accessKey);
        return propertyService.getPortfolio(account, search, filter);
    }

    @PostMapping("/properties")
    @ResponseStatus(HttpStatus.CREATED)
    public RentDtos.PropertyResponse createProperty(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @Valid @RequestBody RentDtos.CreatePropertyRequest request) {
        RentAccount account = resolveAccount(jwt, accessKey);
        return propertyService.createProperty(account, request);
    }

    @PostMapping("/properties/{propertyId}/update")
    public RentDtos.PropertyResponse updateProperty(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @Valid @RequestBody RentDtos.UpdatePropertyRequest request) {
        RentAccount account = resolveAccount(jwt, accessKey);
        return propertyService.updateProperty(account, propertyId, request);
    }

    // ── Property dashboard ────────────────────────────────────────────────────

    @GetMapping("/properties/{propertyId}")
    public RentDtos.PropertyDashboard getPropertyDashboard(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @RequestParam(required = false) String period,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String filter) {
        return propertyService.getPropertyDashboard(resolveAccount(jwt, accessKey), propertyId, period, search, filter);
    }

    // ── Unit management ───────────────────────────────────────────────────────

    @PostMapping("/properties/{propertyId}/units")
    @ResponseStatus(HttpStatus.CREATED)
    public RentDtos.UnitResponse addUnit(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @Valid @RequestBody RentDtos.CreateUnitRequest request) {
        return propertyService.addUnit(resolveAccount(jwt, accessKey), propertyId, request);
    }

    @PostMapping("/properties/{propertyId}/units/{unitId}/update")
    public RentDtos.UnitResponse updateUnit(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String unitId,
            @Valid @RequestBody RentDtos.UpdateUnitRequest request) {
        return propertyService.updateUnit(resolveAccount(jwt, accessKey), propertyId, unitId, request);
    }

    @GetMapping("/properties/{propertyId}/units")
    public List<RentDtos.UnitResponse> listUnits(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireAnyAccess(account, propertyService.requireProperty(propertyId));
        return propertyService.listUnits(propertyId);
    }

    // ── Tenant management ─────────────────────────────────────────────────────

    @PostMapping("/properties/{propertyId}/units/{unitId}/tenants")
    @ResponseStatus(HttpStatus.CREATED)
    public RentDtos.TenantSummary addTenant(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String unitId,
            @Valid @RequestBody RentDtos.CreateTenantRequest request) {
        return propertyService.addTenant(resolveAccount(jwt, accessKey), propertyId, unitId, request);
    }

    @PostMapping("/properties/{propertyId}/units/{unitId}/tenants/{tenantId}/deactivate")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deactivateTenant(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String unitId,
            @PathVariable String tenantId) {
        propertyService.deactivateTenant(resolveAccount(jwt, accessKey), propertyId, tenantId);
    }

    @PostMapping("/properties/{propertyId}/units/{unitId}/tenants/{tenantId}/update")
    public RentDtos.TenantSummary updateTenant(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String unitId,
            @PathVariable String tenantId,
            @Valid @RequestBody RentDtos.UpdateTenantRequest request) {
        return propertyService.updateTenant(resolveAccount(jwt, accessKey), propertyId, tenantId, request);
    }

    // ── Access management ─────────────────────────────────────────────────────

    @PostMapping("/properties/{propertyId}/access")
    @ResponseStatus(HttpStatus.CREATED)
    public RentDtos.PropertyAccessResponse grantAccess(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @Valid @RequestBody RentDtos.GrantAccessRequest request) {
        return propertyService.grantAccessByEmail(resolveAccount(jwt, accessKey), propertyId, request);
    }

    @GetMapping("/properties/{propertyId}/access")
    public List<RentDtos.PropertyAccessResponse> listAccess(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireAnyAccess(account, propertyService.requireProperty(propertyId));
        return propertyService.listAccess(propertyId);
    }

    // ── Lease lookup ──────────────────────────────────────────────────────────

    /**
     * Returns the active lease for a unit, if any.
     */
    @GetMapping("/properties/{propertyId}/units/{unitId}/lease")
    @Transactional(readOnly = true)
    public RentDtos.LeaseResponse getUnitLease(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String unitId) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireAnyAccess(account, propertyService.requireProperty(propertyId));
        var unit = unitRepository.findById(unitId)
                .filter(u -> u.getProperty().getId().equals(propertyId))
                .orElseThrow(() -> new ApiException(404, "Unit not found"));
        // The running lease, or the just-ended one a tenant is still holding over on
        // (so the manager can still give notice or terminate it).
        var lease = leaseService.findActiveLease(unitId)
                .or(() -> unit.getActiveTenant() == null ? java.util.Optional.empty()
                        : leaseService.findRenewableLeaseForTenant(unit.getActiveTenant().getId()));
        return lease
                .map(leaseService::toResponse)
                .orElseThrow(() -> new ApiException(404, "No active lease for this unit"));
    }

    // ── Charge management ─────────────────────────────────────────────────────

    @PostMapping("/properties/{propertyId}/charges/generate")
    @ResponseStatus(HttpStatus.CREATED)
    public List<RentDtos.ChargeResponse> generateCharges(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @Valid @RequestBody RentDtos.GenerateChargesRequest request) {
        return chargeService.generateCharges(resolveAccount(jwt, accessKey), propertyId, request);
    }

    @PostMapping("/properties/{propertyId}/units/{unitId}/charges/generate")
    @ResponseStatus(HttpStatus.CREATED)
    public RentDtos.ChargeResponse generateChargeForUnit(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String unitId,
            @Valid @RequestBody RentDtos.GenerateChargesRequest request) {
        return chargeService.generateChargeForUnit(resolveAccount(jwt, accessKey), propertyId, unitId, request);
    }

    @GetMapping("/properties/{propertyId}/charges")
    public List<RentDtos.ChargeResponse> listCharges(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @RequestParam(required = false) String period) {
        String p = period != null && !period.isBlank() ? period : YearMonth.now().toString();
        return chargeService.getChargesForProperty(resolveAccount(jwt, accessKey), propertyId, p);
    }

    @PostMapping("/properties/{propertyId}/charges/{chargeId}/status")
    public RentDtos.ChargeResponse updateChargeStatus(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable Long chargeId,
            @Valid @RequestBody RentDtos.UpdateChargeStatusRequest request) {
        return chargeService.updateStatus(resolveAccount(jwt, accessKey), propertyId, chargeId, request);
    }

    // ── Manual payment recording ──────────────────────────────────────────────

    /**
     * Records a manual payment (cash, MoMo transfer, bank deposit) against a
     * charge. Overpayment is rejected unless {@code carryCredit = true}.
     */
    @PostMapping("/properties/{propertyId}/charges/{chargeId}/payments")
    @ResponseStatus(HttpStatus.CREATED)
    public RentDtos.PaymentSummary recordManualPayment(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable Long chargeId,
            @Valid @RequestBody RentDtos.RecordManualPaymentRequest request) {
        return chargeService.recordManualPayment(
                resolveAccount(jwt, accessKey), propertyId, chargeId, request);
    }

    // ── QR token regeneration ─────────────────────────────────────────────────

    @PostMapping("/properties/{propertyId}/units/{unitId}/tenants/{tenantId}/regenerate-token")
    public RentDtos.TenantSummary regenerateTenantPayToken(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String unitId,
            @PathVariable String tenantId) {
        return propertyService.regenerateTenantPayToken(resolveAccount(jwt, accessKey), propertyId, tenantId);
    }

    @PostMapping("/properties/{propertyId}/regenerate-token")
    public RentDtos.PropertyResponse regeneratePropertyQrToken(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId) {
        return propertyService.regeneratePropertyQrToken(resolveAccount(jwt, accessKey), propertyId);
    }

    // ── QR image download ─────────────────────────────────────────────────────

    @GetMapping("/properties/{propertyId}/units/{unitId}/qr")
    public void downloadUnitQr(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String unitId,
            @RequestParam(defaultValue = "png") String format,
            @RequestParam(defaultValue = "300") int size,
            HttpServletResponse response) throws IOException {

        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireAnyAccess(account, propertyService.requireProperty(propertyId));

        RentUnit unit = unitRepository.findById(unitId)
                .filter(u -> u.getProperty().getId().equals(propertyId))
                .orElseThrow(() -> new ApiException(404, "Unit not found"));

        if (unit.getQrToken() == null || unit.getQrToken().isBlank()) {
            throw new ApiException(409, "Unit does not have a QR token yet");
        }

        String payUrl   = customerUrl + "/rent/pay/" + unit.getQrToken();
        int safeSize    = Math.max(100, Math.min(size, 1200));
        String filename = "unit-" + unit.getUnitNumber().replaceAll("[^a-zA-Z0-9_-]", "_");

        if ("svg".equalsIgnoreCase(format)) {
            response.setContentType("image/svg+xml");
            response.setHeader("Content-Disposition", "attachment; filename=\"" + filename + ".svg\"");
            response.getWriter().write(rentQrService.svgString(payUrl, safeSize));
        } else {
            response.setContentType("image/png");
            response.setHeader("Content-Disposition", "attachment; filename=\"" + filename + ".png\"");
            response.getOutputStream().write(rentQrService.pngBytes(payUrl, safeSize));
        }
    }

    @PostMapping("/properties/{propertyId}/units/{unitId}/regenerate-qr")
    public RentDtos.UnitResponse regenerateUnitQrToken(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String unitId) {
        return propertyService.regenerateUnitQrToken(resolveAccount(jwt, accessKey), propertyId, unitId);
    }

    @GetMapping("/properties/{propertyId}/qr-bulk")
    public void downloadBulkQrPdf(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            HttpServletResponse response) throws IOException {

        RentAccount account = resolveAccount(jwt, accessKey);
        RentProperty property = propertyService.requireProperty(propertyId);
        propertyService.requireAnyAccess(account, property);

        List<RentUnit> units = unitRepository.findByProperty_IdOrderByUnitNumberAsc(propertyId);
        String filename = property.getName().replaceAll("[^a-zA-Z0-9_-]", "_") + "_QR_codes.pdf";

        response.setContentType("application/pdf");
        response.setHeader("Content-Disposition", "attachment; filename=\"" + filename + "\"");
        response.getOutputStream().write(rentQrService.bulkPdfBytes(property, units));
    }

    // ── CSV export ────────────────────────────────────────────────────────────

    @GetMapping("/properties/{propertyId}/export")
    public void exportCsv(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @RequestParam(required = false) String period,
            HttpServletResponse response) throws IOException {

        RentAccount account = resolveAccount(jwt, accessKey);
        RentProperty property = propertyService.requireProperty(propertyId);
        propertyService.requireAnyAccess(account, property);

        String p = (period != null && !period.isBlank()) ? period.trim() : YearMonth.now().toString();
        List<RentCharge> charges = chargeRepository.findByPropertyIdAndPeriodLabel(propertyId, p);

        String filename = property.getName().replaceAll("[^a-zA-Z0-9_-]", "_") + "_" + p + ".csv";
        response.setContentType("text/csv;charset=UTF-8");
        response.setHeader("Content-Disposition", "attachment; filename=\"" + filename + "\"");

        try (PrintWriter writer = response.getWriter()) {
            writer.println("Unit,Tenant,Amount,Currency,Period,Due Date,Status,Paid Amount,Outstanding,Notes");
            for (RentCharge c : charges) {
                writer.printf("\"%s\",\"%s\",%d,\"%s\",\"%s\",\"%s\",\"%s\",%d,%d,\"%s\"%n",
                        escapeCsv(c.getUnit().getUnitNumber()),
                        escapeCsv(c.getTenant().getName()),
                        c.getAmount(), c.getCurrency(), c.getPeriodLabel(),
                        c.getDueDate() != null ? c.getDueDate().toString() : "",
                        c.getStatus().name(),
                        c.getPaidAmount(), c.getOutstandingAmount(),
                        escapeCsv(c.getNotes() != null ? c.getNotes() : ""));
            }
        }
    }

    private static String escapeCsv(String value) {
        if (value == null) return "";
        return value.replace("\"", "\"\"");
    }

    // ── Maintenance ───────────────────────────────────────────────────────────

    @GetMapping("/properties/{propertyId}/maintenance")
    public java.util.List<RentDtos.MaintenanceRequest> listMaintenance(
            @org.springframework.security.core.annotation.AuthenticationPrincipal org.springframework.security.oauth2.jwt.Jwt jwt,
            @org.springframework.web.bind.annotation.RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @org.springframework.web.bind.annotation.PathVariable String propertyId) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireAnyAccess(account, propertyService.requireProperty(propertyId));
        return maintenanceService.listForProperty(propertyId);
    }

    @org.springframework.web.bind.annotation.PostMapping("/properties/{propertyId}/maintenance/{requestId}/status")
    public RentDtos.MaintenanceRequest updateMaintenanceStatus(
            @org.springframework.security.core.annotation.AuthenticationPrincipal org.springframework.security.oauth2.jwt.Jwt jwt,
            @org.springframework.web.bind.annotation.RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @org.springframework.web.bind.annotation.PathVariable String propertyId,
            @org.springframework.web.bind.annotation.PathVariable String requestId,
            @org.springframework.web.bind.annotation.RequestBody RentDtos.UpdateMaintenanceStatusRequest req) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireManagerAccess(account, propertyService.requireProperty(propertyId));
        if ((req.status() == null || req.status().isBlank())
                && req.priority() == null && req.assigneeName() == null
                && req.assigneePhone() == null && req.boardOrder() == null) {
            throw new ApiException(400, "Status is required");
        }
        return maintenanceService.update(
                propertyId, requestId, req.status(), req.priority(),
                req.assigneeName(), req.assigneePhone(), req.boardOrder());
    }

    /**
     * Kanban update for a maintenance card — status, priority, assignee and/or board order
     * (all optional, null = no change).
     */
    @PatchMapping("/properties/{propertyId}/maintenance/{requestId}")
    public RentDtos.MaintenanceRequest updateMaintenance(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String requestId,
            @Valid @RequestBody RentDtos.UpdateMaintenanceRequest req) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireManagerAccess(account, propertyService.requireProperty(propertyId));
        return maintenanceService.update(
                propertyId, requestId, req.status(), req.priority(),
                req.assigneeName(), req.assigneePhone(), req.boardOrder());
    }

    // ── Tenant broadcasts ─────────────────────────────────────────────────────

    /**
     * Create a broadcast to tenants for a property (in-app / WhatsApp / email).
     * Targets ALL, OVERDUE, or specific UNIT_IDS.
     */
    @PostMapping("/properties/{propertyId}/broadcasts")
    @ResponseStatus(HttpStatus.CREATED)
    public PropertyBroadcastDtos.BroadcastResponse createBroadcast(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @Valid @RequestBody PropertyBroadcastDtos.CreateBroadcastRequest request) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireManagerAccess(account, propertyService.requireProperty(propertyId));
        String createdBy = account.getEmail() != null ? account.getEmail() : account.getId();
        return broadcastService.createBroadcast(propertyId, request, createdBy);
    }

    /** List broadcasts sent for a property (newest first). */
    @GetMapping("/properties/{propertyId}/broadcasts")
    public PropertyBroadcastDtos.BroadcastListResponse listBroadcasts(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireAnyAccess(account, propertyService.requireProperty(propertyId));
        return broadcastService.listBroadcasts(propertyId);
    }

    @GetMapping("/properties/{propertyId}/broadcasts/{broadcastId}")
    public PropertyBroadcastDtos.BroadcastResponse getBroadcast(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String broadcastId) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireAnyAccess(account, propertyService.requireProperty(propertyId));
        return broadcastService.getBroadcast(broadcastId);
    }

    @GetMapping("/properties/{propertyId}/broadcasts/{broadcastId}/receipts")
    public PropertyBroadcastDtos.BroadcastReceiptsResponse getBroadcastReceipts(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String broadcastId) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireAnyAccess(account, propertyService.requireProperty(propertyId));
        return broadcastService.getBroadcastReceipts(broadcastId);
    }

    @GetMapping("/properties/{propertyId}/broadcasts-stats")
    public PropertyBroadcastDtos.BroadcastStatsResponse getBroadcastStats(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireAnyAccess(account, propertyService.requireProperty(propertyId));
        return broadcastService.getBroadcastStats(propertyId);
    }

    /**
     * Delivery state of the automatic overdue reminders (Notified → Delivered → Seen / Failed),
     * one entry per rent charge. Read-only: reminders are sent automatically.
     */
    @GetMapping("/properties/{propertyId}/dispatch-status")
    public List<PropertyBroadcastDtos.DispatchStatusItem> getDispatchStatus(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireAnyAccess(account, propertyService.requireProperty(propertyId));
        return broadcastService.listDispatchStatus(propertyId);
    }

    @PostMapping("/properties/{propertyId}/broadcasts/{broadcastId}/cancel")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancelBroadcast(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String broadcastId) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireManagerAccess(account, propertyService.requireProperty(propertyId));
        broadcastService.cancelBroadcast(broadcastId);
    }

    // ── Reports & statements ──────────────────────────────────────────────────

    /** Portfolio aggregates, or a single property's when {@code propertyId} is given. */
    @GetMapping("/reports")
    public RentDtos.ReportsResponse getReports(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @RequestParam(required = false) String propertyId) {
        return reportService.getReport(resolveAccount(jwt, accessKey), propertyId);
    }

    /**
     * Rent-book activity series (one point per month, portfolio totals from charges).
     * Month/year selector on the FE passes {@code period=YYYY-MM}; chart ends at that month.
     */
    @GetMapping("/rent-book")
    public RentDtos.RentBookSeriesResponse getRentBook(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @RequestParam(required = false) String period,
            @RequestParam(required = false) Integer months) {
        return reportService.getRentBookSeries(resolveAccount(jwt, accessKey), period, months);
    }

    /** JSON statement rows (charges + payments) for a month — the FE renders the PDF. */
    @GetMapping("/properties/{propertyId}/statement")
    public RentDtos.StatementResponse getStatement(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @RequestParam(required = false) String period) {
        return reportService.getStatement(resolveAccount(jwt, accessKey), propertyId, period);
    }

    // ── Lease lifecycle ───────────────────────────────────────────────────────

    @PostMapping("/properties/{propertyId}/leases/{leaseId}/renew")
    @ResponseStatus(HttpStatus.CREATED)
    public RentDtos.LeaseResponse renewLease(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String leaseId,
            @Valid @RequestBody RentDtos.RenewLeaseRequest request) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireManagerAccess(account, propertyService.requireProperty(propertyId));
        return leaseService.renewLease(propertyId, leaseId, request.termMonths(), account.getEmail());
    }

    @PostMapping("/properties/{propertyId}/leases/{leaseId}/give-notice")
    public RentDtos.LeaseResponse giveNotice(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String leaseId,
            @Valid @RequestBody RentDtos.GiveNoticeRequest request) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireManagerAccess(account, propertyService.requireProperty(propertyId));
        return leaseService.giveNotice(
                propertyId, leaseId, request.effectiveDate(), request.reason(), account.getEmail());
    }

    @PostMapping("/properties/{propertyId}/leases/{leaseId}/terminate")
    public RentDtos.LeaseResponse terminateLease(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String leaseId,
            @Valid @RequestBody(required = false) RentDtos.TerminateLeaseRequest request) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireManagerAccess(account, propertyService.requireProperty(propertyId));
        return leaseService.terminateLease(
                propertyId, leaseId, request != null ? request.reason() : null, account.getEmail());
    }

    // ── Collections ───────────────────────────────────────────────────────────

    @GetMapping("/collections")
    public List<RentDtos.CollectionItem> listCollections(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @RequestParam(required = false) String propertyId) {
        return reportService.listCollections(resolveAccount(jwt, accessKey), propertyId);
    }

    @PostMapping("/properties/{propertyId}/charges/{chargeId}/collections-touch")
    public RentDtos.CollectionItem collectionsTouch(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable Long chargeId,
            @Valid @RequestBody(required = false) RentDtos.CollectionsTouchRequest request) {
        return reportService.touchCollection(
                resolveAccount(jwt, accessKey), propertyId, chargeId,
                request != null ? request.note() : null);
    }

    // ── Staff & roles ─────────────────────────────────────────────────────────

    @PostMapping("/properties/{propertyId}/access/revoke")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revokeAccess(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @Valid @RequestBody RentDtos.RevokeAccessRequest request) {
        propertyService.revokeAccessByEmail(resolveAccount(jwt, accessKey), propertyId, request.email());
    }

    @DeleteMapping("/properties/{propertyId}/access")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revokeAccessByQuery(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @RequestParam String email) {
        propertyService.revokeAccessByEmail(resolveAccount(jwt, accessKey), propertyId, email);
    }

    /** Change a member's role, or pass {@code active=false} to revoke them. */
    // ── Property logo (shown on the tenant pay page and receipts) ─────────────

    @GetMapping("/properties/{propertyId}/logo")
    public java.util.Map<String, String> getLogo(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId) {
        RentAccount account = resolveAccount(jwt, accessKey);
        RentProperty property = propertyService.requireProperty(propertyId);
        propertyService.requireManagerAccess(account, property);
        return java.util.Collections.singletonMap("logoUrl", property.getLogoUrl());
    }

    @PostMapping("/properties/{propertyId}/logo")
    public java.util.Map<String, String> setLogo(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @RequestBody java.util.Map<String, String> body) {
        RentAccount account = resolveAccount(jwt, accessKey);
        propertyService.requireManagerAccess(account, propertyService.requireProperty(propertyId));
        propertyService.setLogo(propertyId, body.get("logoUrl"));
        return java.util.Collections.singletonMap("logoUrl", propertyService.requireProperty(propertyId).getLogoUrl());
    }

    @PatchMapping("/properties/{propertyId}/access")
    public RentDtos.PropertyAccessResponse updateAccess(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @Valid @RequestBody RentDtos.UpdateAccessRequest request) {
        return propertyService.updateAccessByEmail(resolveAccount(jwt, accessKey), propertyId, request);
    }

    // ── Simple property accounting ────────────────────────────────────────────

    @GetMapping("/properties/{propertyId}/accounting/summary")
    public RentDtos.PropertyAccountingSummary getAccountingSummary(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to) {
        return accountingService.getSummary(
                resolveAccount(jwt, accessKey),
                propertyId,
                from != null && !from.isBlank() ? java.time.LocalDate.parse(from) : null,
                to != null && !to.isBlank() ? java.time.LocalDate.parse(to) : null);
    }

    @GetMapping("/properties/{propertyId}/accounting/ledger")
    public RentDtos.PropertyAccountingLedgerResponse getAccountingLedger(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size) {
        return accountingService.getLedger(
                resolveAccount(jwt, accessKey),
                propertyId,
                from != null && !from.isBlank() ? java.time.LocalDate.parse(from) : null,
                to != null && !to.isBlank() ? java.time.LocalDate.parse(to) : null,
                page,
                size);
    }

    @PostMapping("/properties/{propertyId}/accounting/expenses")
    @ResponseStatus(HttpStatus.CREATED)
    public RentDtos.PropertyExpenseResponse createExpense(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @Valid @RequestBody RentDtos.CreatePropertyExpenseRequest request) {
        return accountingService.createExpense(resolveAccount(jwt, accessKey), propertyId, request);
    }

    @GetMapping("/properties/{propertyId}/accounting/expenses")
    public List<RentDtos.PropertyExpenseResponse> listExpenses(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId) {
        return accountingService.listExpenses(resolveAccount(jwt, accessKey), propertyId);
    }

    // ── Deposit ledger ────────────────────────────────────────────────────────

    @GetMapping("/properties/{propertyId}/units/{unitId}/deposit-ledger")
    public RentDtos.DepositLedgerResponse getDepositLedger(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String unitId) {
        return opsService.getDepositLedger(resolveAccount(jwt, accessKey), propertyId, unitId);
    }

    @PostMapping("/properties/{propertyId}/units/{unitId}/deposit-ledger")
    @ResponseStatus(HttpStatus.CREATED)
    public RentDtos.DepositLedgerResponse addDepositEntry(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String unitId,
            @Valid @RequestBody RentDtos.DepositLedgerRequest request) {
        return opsService.addDepositEntry(resolveAccount(jwt, accessKey), propertyId, unitId, request);
    }

    // ── Vacancy pipeline ──────────────────────────────────────────────────────

    @GetMapping("/properties/{propertyId}/viewing-leads")
    public List<RentDtos.ViewingLeadResponse> listViewingLeads(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @RequestParam(required = false) String status) {
        return opsService.listViewingLeads(resolveAccount(jwt, accessKey), propertyId, status);
    }

    @PostMapping("/properties/{propertyId}/viewing-leads")
    @ResponseStatus(HttpStatus.CREATED)
    public RentDtos.ViewingLeadResponse createViewingLead(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @Valid @RequestBody RentDtos.CreateViewingLeadRequest request) {
        return opsService.createViewingLead(resolveAccount(jwt, accessKey), propertyId, request);
    }

    @PatchMapping("/properties/{propertyId}/viewing-leads/{leadId}")
    public RentDtos.ViewingLeadResponse updateViewingLead(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String leadId,
            @Valid @RequestBody RentDtos.UpdateViewingLeadRequest request) {
        return opsService.updateViewingLead(resolveAccount(jwt, accessKey), propertyId, leadId, request);
    }

    // ── Utilities / other charges ─────────────────────────────────────────────

    @PostMapping("/properties/{propertyId}/charges/adhoc")
    @ResponseStatus(HttpStatus.CREATED)
    public RentDtos.ChargeResponse createAdhocCharge(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @Valid @RequestBody RentDtos.AdhocChargeRequest request) {
        return opsService.createAdhocCharge(resolveAccount(jwt, accessKey), propertyId, request);
    }

    /** Bill every occupied unit the same utility/other charge (property config). */
    @PostMapping("/properties/{propertyId}/charges/utility-all")
    @ResponseStatus(HttpStatus.CREATED)
    public RentDtos.PropertyUtilityChargeResponse createUtilityChargeForOccupied(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @Valid @RequestBody RentDtos.PropertyUtilityChargeRequest request) {
        return opsService.createUtilityChargeForOccupied(
                resolveAccount(jwt, accessKey), propertyId, request);
    }

    // ── Move-in / move-out checklist ──────────────────────────────────────────

    @GetMapping("/properties/{propertyId}/leases/{leaseId}/checklist")
    public RentDtos.ChecklistResponse getChecklist(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String leaseId,
            @RequestParam(defaultValue = "MOVE_IN") String type) {
        return opsService.getChecklist(resolveAccount(jwt, accessKey), propertyId, leaseId, type);
    }

    // ── Tenant screening ──────────────────────────────────────────────────────

    @PostMapping("/tenant-screening")
    public RentDtos.TenantScreeningResponse screenTenant(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @Valid @RequestBody RentDtos.TenantScreeningRequest request) {
        return tenantScreeningService.screen(resolveAccount(jwt, accessKey), request);
    }

    @PatchMapping("/properties/{propertyId}/leases/{leaseId}/checklist/{checklistId}/items/{itemId}")
    public RentDtos.ChecklistResponse updateChecklistItem(
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey,
            @PathVariable String propertyId,
            @PathVariable String leaseId,
            @PathVariable String checklistId,
            @PathVariable String itemId,
            @Valid @RequestBody RentDtos.UpdateChecklistItemRequest request) {
        return opsService.updateChecklistItem(
                resolveAccount(jwt, accessKey), propertyId, leaseId, checklistId, itemId, request.done());
    }
}
