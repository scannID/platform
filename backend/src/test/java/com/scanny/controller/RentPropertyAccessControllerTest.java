package com.scanny.controller;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.scanny.dto.DeviceBindingDtos;
import com.scanny.dto.PropertyBroadcastDtos.CreateBroadcastRequest;
import com.scanny.entity.RentAccount;
import com.scanny.entity.RentProperty;
import com.scanny.exception.ApiException;
import com.scanny.service.PropertyBroadcastService;
import com.scanny.service.QrDeviceBindingService;
import com.scanny.service.RentAccountService;
import com.scanny.service.RentPropertyService;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.oauth2.jwt.Jwt;

@ExtendWith(MockitoExtension.class)
class RentPropertyAccessControllerTest {

    @Mock private PropertyBroadcastService broadcastService;
    @Mock private QrDeviceBindingService deviceBindingService;
    @Mock private RentAccountService accountService;
    @Mock private RentPropertyService propertyService;

    private PropertyBroadcastController broadcastController;
    private RentDeviceBindingController deviceBindingController;

    private Jwt jwt;
    private RentAccount account;
    private RentProperty propertyA;
    private RentProperty propertyB;

    @BeforeEach
    void setUp() {
        broadcastController = new PropertyBroadcastController(
                broadcastService, accountService, propertyService);
        deviceBindingController = new RentDeviceBindingController(
                deviceBindingService, accountService, propertyService);

        jwt = Jwt.withTokenValue("token")
                .header("alg", "none")
                .subject(UUID.randomUUID().toString())
                .claim("email", "manager-a@example.com")
                .build();

        account = new RentAccount();
        account.setId("RA-A");
        account.setEmail("manager-a@example.com");

        propertyA = new RentProperty();
        propertyA.setId("RP-A");
        propertyB = new RentProperty();
        propertyB.setId("RP-B");

        when(accountService.handleLogin(jwt)).thenReturn(account);
    }

    @Test
    void broadcastListDeniedForOtherProperty() {
        when(propertyService.requireProperty("RP-B")).thenReturn(propertyB);
        doThrow(new ApiException(403, "You do not have access to this property"))
                .when(propertyService).requireAnyAccess(account, propertyB);

        assertThatThrownBy(() -> broadcastController.listBroadcasts("RP-B", jwt))
                .isInstanceOf(ApiException.class)
                .extracting(ex -> ((ApiException) ex).getStatus())
                .isEqualTo(403);

        verify(broadcastService, never()).listBroadcasts(any());
    }

    @Test
    void broadcastCreateDeniedForOtherProperty() {
        when(propertyService.requireProperty("RP-B")).thenReturn(propertyB);
        doThrow(new ApiException(403, "You do not have manager access to this property"))
                .when(propertyService).requireManagerAccess(account, propertyB);

        CreateBroadcastRequest req = new CreateBroadcastRequest(
                "Hello", "Body", "INFO", false, false, null, "ALL", null);

        assertThatThrownBy(() -> broadcastController.createBroadcast("RP-B", req, jwt))
                .isInstanceOf(ApiException.class)
                .extracting(ex -> ((ApiException) ex).getStatus())
                .isEqualTo(403);

        verify(broadcastService, never()).createBroadcast(any(), any(), any());
    }

    @Test
    void broadcastListAllowedForOwnProperty() {
        when(propertyService.requireProperty("RP-A")).thenReturn(propertyA);
        doNothing().when(propertyService).requireAnyAccess(account, propertyA);
        when(broadcastService.listBroadcasts("RP-A"))
                .thenReturn(new com.scanny.dto.PropertyBroadcastDtos.BroadcastListResponse(List.of(), 0));

        broadcastController.listBroadcasts("RP-A", jwt);

        verify(propertyService).requireAnyAccess(account, propertyA);
        verify(broadcastService).listBroadcasts("RP-A");
    }

    @Test
    void deviceBindingsListDeniedForOtherProperty() {
        when(propertyService.requireProperty("RP-B")).thenReturn(propertyB);
        doThrow(new ApiException(403, "You do not have access to this property"))
                .when(propertyService).requireAnyAccess(account, propertyB);

        assertThatThrownBy(() -> deviceBindingController.listBindings("RP-B", jwt))
                .isInstanceOf(ApiException.class)
                .extracting(ex -> ((ApiException) ex).getStatus())
                .isEqualTo(403);

        verify(deviceBindingService, never()).getPropertyBindings(any());
    }

    @Test
    void deviceBindingsRevokeDeniedWithoutManagerAccess() {
        when(propertyService.requireProperty("RP-B")).thenReturn(propertyB);
        doThrow(new ApiException(403, "You do not have manager access to this property"))
                .when(propertyService).requireManagerAccess(account, propertyB);

        var req = new DeviceBindingDtos.RevokeBindingRequest("lost phone");

        assertThatThrownBy(() -> deviceBindingController.revokeBinding("RP-B", 9L, req, jwt))
                .isInstanceOf(ApiException.class)
                .extracting(ex -> ((ApiException) ex).getStatus())
                .isEqualTo(403);

        verify(deviceBindingService, never()).revokeBinding(any(), any(), any());
    }

    @Test
    void deviceBindingsRevokeAllowedWithManagerAccess() {
        when(propertyService.requireProperty("RP-A")).thenReturn(propertyA);
        doNothing().when(propertyService).requireManagerAccess(account, propertyA);

        var req = new DeviceBindingDtos.RevokeBindingRequest("lost phone");
        deviceBindingController.revokeBinding("RP-A", 9L, req, jwt);

        verify(propertyService).requireManagerAccess(eq(account), eq(propertyA));
        verify(deviceBindingService).revokeBinding(9L, "RA-A", "lost phone");
    }
}
