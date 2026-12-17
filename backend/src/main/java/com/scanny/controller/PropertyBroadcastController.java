package com.scanny.controller;

import com.scanny.dto.PropertyBroadcastDtos.*;
import com.scanny.entity.RentAccount;
import com.scanny.exception.ApiException;
import com.scanny.service.PropertyBroadcastService;
import com.scanny.service.RentAccountService;
import com.scanny.service.RentPropertyService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * Property manager broadcast endpoints.
 *
 * <p>Allows property managers to send announcements to tenants.
 * Every endpoint resolves the caller's rent account and checks property access.
 */
@RestController
@RequestMapping("/api/properties/{propertyId}/broadcasts")
public class PropertyBroadcastController {

    private final PropertyBroadcastService broadcastService;
    private final RentAccountService accountService;
    private final RentPropertyService propertyService;

    public PropertyBroadcastController(
            PropertyBroadcastService broadcastService,
            RentAccountService accountService,
            RentPropertyService propertyService) {
        this.broadcastService = broadcastService;
        this.accountService = accountService;
        this.propertyService = propertyService;
    }

    @PostMapping
    public ResponseEntity<BroadcastResponse> createBroadcast(
            @PathVariable String propertyId,
            @Valid @RequestBody CreateBroadcastRequest request,
            @AuthenticationPrincipal Jwt jwt
    ) {
        RentAccount account = requireAccount(jwt);
        propertyService.requireManagerAccess(account, propertyService.requireProperty(propertyId));
        String createdBy = account.getEmail() != null ? account.getEmail() : "system";
        BroadcastResponse response = broadcastService.createBroadcast(propertyId, request, createdBy);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @GetMapping
    public ResponseEntity<BroadcastListResponse> listBroadcasts(
            @PathVariable String propertyId,
            @AuthenticationPrincipal Jwt jwt) {
        RentAccount account = requireAccount(jwt);
        propertyService.requireAnyAccess(account, propertyService.requireProperty(propertyId));
        return ResponseEntity.ok(broadcastService.listBroadcasts(propertyId));
    }

    @GetMapping("/{broadcastId}")
    public ResponseEntity<BroadcastResponse> getBroadcast(
            @PathVariable String propertyId,
            @PathVariable String broadcastId,
            @AuthenticationPrincipal Jwt jwt
    ) {
        RentAccount account = requireAccount(jwt);
        propertyService.requireAnyAccess(account, propertyService.requireProperty(propertyId));
        return ResponseEntity.ok(broadcastService.getBroadcast(broadcastId));
    }

    @PatchMapping("/{broadcastId}")
    public ResponseEntity<BroadcastResponse> updateBroadcast(
            @PathVariable String propertyId,
            @PathVariable String broadcastId,
            @Valid @RequestBody UpdateBroadcastRequest request,
            @AuthenticationPrincipal Jwt jwt
    ) {
        RentAccount account = requireAccount(jwt);
        propertyService.requireManagerAccess(account, propertyService.requireProperty(propertyId));
        return ResponseEntity.ok(broadcastService.updateBroadcast(broadcastId, request));
    }

    @DeleteMapping("/{broadcastId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancelBroadcast(
            @PathVariable String propertyId,
            @PathVariable String broadcastId,
            @AuthenticationPrincipal Jwt jwt
    ) {
        RentAccount account = requireAccount(jwt);
        propertyService.requireManagerAccess(account, propertyService.requireProperty(propertyId));
        broadcastService.cancelBroadcast(broadcastId);
    }

    @GetMapping("/{broadcastId}/receipts")
    public ResponseEntity<BroadcastReceiptsResponse> getBroadcastReceipts(
            @PathVariable String propertyId,
            @PathVariable String broadcastId,
            @AuthenticationPrincipal Jwt jwt
    ) {
        RentAccount account = requireAccount(jwt);
        propertyService.requireAnyAccess(account, propertyService.requireProperty(propertyId));
        return ResponseEntity.ok(broadcastService.getBroadcastReceipts(broadcastId));
    }

    @GetMapping("/stats")
    public ResponseEntity<BroadcastStatsResponse> getBroadcastStats(
            @PathVariable String propertyId,
            @AuthenticationPrincipal Jwt jwt) {
        RentAccount account = requireAccount(jwt);
        propertyService.requireAnyAccess(account, propertyService.requireProperty(propertyId));
        return ResponseEntity.ok(broadcastService.getBroadcastStats(propertyId));
    }

    private RentAccount requireAccount(Jwt jwt) {
        if (jwt == null) {
            throw new ApiException(401, "Authentication required");
        }
        return accountService.handleLogin(jwt);
    }
}
