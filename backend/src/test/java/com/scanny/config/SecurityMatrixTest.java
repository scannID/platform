package com.scanny.config;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(TestJwtConfig.class)
class SecurityMatrixTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void healthIsPublic() throws Exception {
        mockMvc.perform(get("/api/health")).andExpect(status().isOk());
    }

    @Test
    void adminRequiresAuth() throws Exception {
        mockMvc.perform(get("/api/admin/dashboard/metrics")).andExpect(status().isUnauthorized());
    }

    @Test
    void merchantBusinessListRequiresAuth() throws Exception {
        mockMvc.perform(get("/api/businesses")).andExpect(status().isUnauthorized());
    }

    @Test
    void ticketListRequiresAuth() throws Exception {
        mockMvc.perform(get("/api/tickets")).andExpect(status().isUnauthorized());
    }

    @Test
    void operationsKitchenRequiresAuth() throws Exception {
        mockMvc.perform(get("/api/businesses/demo/operations/kitchen/orders"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void operationsTablesRequireAuth() throws Exception {
        mockMvc.perform(get("/api/businesses/demo/operations/tables"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void operationsReservationsRequireAuth() throws Exception {
        mockMvc.perform(get("/api/businesses/demo/operations/reservations"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void operationsEndpointRejectsWrongRole() throws Exception {
        mockMvc.perform(get("/api/businesses/demo/operations/kitchen/orders")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_CUSTOMER"))))
                .andExpect(status().isForbidden());
    }

    @Test
    void operationsEndpointAllowsMerchantRole() throws Exception {
        mockMvc.perform(get("/api/businesses/demo/operations/kitchen/orders")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_MERCHANT"))))
                .andExpect(result -> {
                    int s = result.getResponse().getStatus();
                    if (s == 401 || s == 403) {
                        throw new AssertionError("Merchant role should pass security layer, got " + s);
                    }
                });
    }

    @Test
    void operationsEndpointAllowsStaffRoleAtSecurityLayer() throws Exception {
        // Spring Security must admit ROLE_STAFF (not 403). A later 401 from
        // OperationsAccessService is expected when no BusinessStaff row is linked.
        mockMvc.perform(get("/api/businesses/demo/operations/kitchen/orders")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_STAFF"))))
                .andExpect(result -> {
                    int s = result.getResponse().getStatus();
                    if (s == 403) {
                        throw new AssertionError("Staff role should not be forbidden by security layer");
                    }
                });
    }

    @Test
    void operationsBranchesRejectStaffRole() throws Exception {
        mockMvc.perform(get("/api/businesses/demo/operations/branches")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_STAFF"))))
                .andExpect(status().isForbidden());
    }

    @Test
    void rentDashboardRequiresAuthOrLegacyKey() throws Exception {
        mockMvc.perform(get("/api/public/rent/dashboard/me"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void rentDeviceBindingsRequiresAuth() throws Exception {
        mockMvc.perform(get("/api/rent/properties/RP-DEMO/device-bindings"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void rentDeviceBindingsRejectsMerchantRole() throws Exception {
        mockMvc.perform(get("/api/rent/properties/RP-DEMO/device-bindings")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_MERCHANT"))))
                .andExpect(status().isForbidden());
    }

    @Test
    void rentDeviceBindingsAllowsRentManagerAtSecurityLayer() throws Exception {
        mockMvc.perform(get("/api/rent/properties/RP-DEMO/device-bindings")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_RENT_MANAGER"))))
                .andExpect(result -> {
                    int s = result.getResponse().getStatus();
                    if (s == 403) {
                        throw new AssertionError("RENT_MANAGER should not be forbidden by security layer");
                    }
                });
    }

    @Test
    void propertyBroadcastsRejectsMerchantRole() throws Exception {
        mockMvc.perform(get("/api/properties/RP-DEMO/broadcasts")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_MERCHANT"))))
                .andExpect(status().isForbidden());
    }

    @Test
    void quickPayTrackIsPublic() throws Exception {
        mockMvc.perform(get("/api/quick-payments/public/track/TRK-NOTEXIST"))
                .andExpect(result -> {
                    int status = result.getResponse().getStatus();
                    if (status == 401 || status == 403) {
                        throw new AssertionError("Public track must not require auth, got " + status);
                    }
                });
    }

    @Test
    void quickPayListRequiresAuth() throws Exception {
        mockMvc.perform(get("/api/quick-payments/codes")).andExpect(status().isUnauthorized());
    }

    @Test
    void publicOrderTrackIsPublic() throws Exception {
        mockMvc.perform(get("/api/orders/public/00000000-0000-0000-0000-000000000001")
                        .param("phone", "700000000"))
                .andExpect(result -> {
                    int status = result.getResponse().getStatus();
                    if (status == 401 || status == 403) {
                        throw new AssertionError("Public order track must not require auth, got " + status);
                    }
                });
    }

    @Test
    void publicMenuIsAllowed() throws Exception {
        mockMvc.perform(get("/api/businesses/demo/menu"))
                .andExpect(result -> {
                    int status = result.getResponse().getStatus();
                    if (status == 401 || status == 403) {
                        throw new AssertionError("Public menu must not require auth, got " + status);
                    }
                });
    }
}
