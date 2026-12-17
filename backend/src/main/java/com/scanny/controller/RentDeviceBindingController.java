package com.scanny.controller;

import com.scanny.dto.DeviceBindingDtos;
import com.scanny.entity.RentAccount;
import com.scanny.exception.ApiException;
import com.scanny.service.QrDeviceBindingService;
import com.scanny.service.RentAccountService;
import com.scanny.service.RentPropertyService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Admin endpoints for managing QR device bindings.
 * Requires rent-manager authentication and property-scoped access.
 */
@RestController
@RequestMapping("/api/rent/properties/{propertyId}/device-bindings")
public class RentDeviceBindingController {

    private final QrDeviceBindingService deviceBindingService;
    private final RentAccountService accountService;
    private final RentPropertyService propertyService;

    public RentDeviceBindingController(
            QrDeviceBindingService deviceBindingService,
            RentAccountService accountService,
            RentPropertyService propertyService) {
        this.deviceBindingService = deviceBindingService;
        this.accountService = accountService;
        this.propertyService = propertyService;
    }

    /**
     * Get all device bindings for a property.
     *
     * <p>GET /api/rent/properties/{propertyId}/device-bindings
     */
    @GetMapping
    public List<DeviceBindingDtos.DeviceBindingInfo> listBindings(
            @PathVariable String propertyId,
            @AuthenticationPrincipal Jwt jwt) {
        RentAccount account = requireAccount(jwt);
        propertyService.requireAnyAccess(account, propertyService.requireProperty(propertyId));
        return deviceBindingService.getPropertyBindings(propertyId);
    }

    /**
     * Get device binding statistics for property dashboard.
     *
     * <p>GET /api/rent/properties/{propertyId}/device-bindings/stats
     */
    @GetMapping("/stats")
    public DeviceBindingDtos.PropertyBindingStats getStats(
            @PathVariable String propertyId,
            @AuthenticationPrincipal Jwt jwt) {
        RentAccount account = requireAccount(jwt);
        propertyService.requireAnyAccess(account, propertyService.requireProperty(propertyId));
        return deviceBindingService.getPropertyStats(propertyId);
    }

    /**
     * Revoke a device binding (admin action).
     * Tenant must scan QR again to rebind.
     *
     * <p>POST /api/rent/properties/{propertyId}/device-bindings/{bindingId}/revoke
     */
    @PostMapping("/{bindingId}/revoke")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revokeBinding(
            @PathVariable String propertyId,
            @PathVariable Long bindingId,
            @Valid @RequestBody DeviceBindingDtos.RevokeBindingRequest request,
            @AuthenticationPrincipal Jwt jwt) {

        RentAccount account = requireAccount(jwt);
        propertyService.requireManagerAccess(account, propertyService.requireProperty(propertyId));

        deviceBindingService.revokeBinding(
            bindingId,
            account.getId(),
            request.reason()
        );
    }

    private RentAccount requireAccount(Jwt jwt) {
        if (jwt == null) {
            throw new ApiException(401, "Authentication required");
        }
        return accountService.handleLogin(jwt);
    }
}
