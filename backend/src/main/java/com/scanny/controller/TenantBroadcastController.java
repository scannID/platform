package com.scanny.controller;

import com.scanny.dto.PropertyBroadcastDtos.*;
import com.scanny.exception.ApiException;
import com.scanny.repository.RentTenantRepository;
import com.scanny.service.PropertyBroadcastService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Legacy tenant broadcast inbox by {@code tenantId}.
 *
 * <p>Prefer {@code /api/public/rent/pay/{token}/broadcasts}. This path stays for
 * compatibility but requires {@code X-Rent-Pay-Token} proving ownership of the
 * path {@code tenantId}.
 */
@RestController
@RequestMapping("/api/tenants/{tenantId}/broadcasts")
public class TenantBroadcastController {

    public static final String PAY_TOKEN_HEADER = "X-Rent-Pay-Token";

    private final PropertyBroadcastService broadcastService;
    private final RentTenantRepository tenantRepository;

    public TenantBroadcastController(
            PropertyBroadcastService broadcastService,
            RentTenantRepository tenantRepository) {
        this.broadcastService = broadcastService;
        this.tenantRepository = tenantRepository;
    }

    @GetMapping
    public ResponseEntity<TenantBroadcastListResponse> listBroadcasts(
            @PathVariable String tenantId,
            @RequestHeader(value = PAY_TOKEN_HEADER, required = false) String payToken) {
        requireTenantPayToken(tenantId, payToken);
        return ResponseEntity.ok(broadcastService.listTenantBroadcasts(tenantId));
    }

    @PostMapping("/{receiptId}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markBroadcastRead(
            @PathVariable String tenantId,
            @PathVariable String receiptId,
            @RequestHeader(value = PAY_TOKEN_HEADER, required = false) String payToken
    ) {
        requireTenantPayToken(tenantId, payToken);
        broadcastService.markBroadcastRead(receiptId, tenantId);
    }

    private void requireTenantPayToken(String tenantId, String payToken) {
        if (payToken == null || payToken.isBlank()) {
            throw new ApiException(401, "X-Rent-Pay-Token header is required");
        }
        var tenant = tenantRepository.findByPayToken(payToken.trim())
                .orElseThrow(() -> new ApiException(401, "Invalid pay token"));
        if (!tenant.getId().equals(tenantId)) {
            throw new ApiException(403, "Pay token does not match tenant");
        }
    }
}
