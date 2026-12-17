package com.scanny.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.scanny.config.TestJwtConfig;
import com.scanny.dto.RentDtos;
import com.scanny.exception.ApiException;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;

import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** End-to-end smoke test of the rent ops endpoints (reports, lifecycle, collections, ledger, ...). */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(TestJwtConfig.class)
class RentOpsIntegrationTest {

    private static final String BASE = "/api/public/rent/dashboard";

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private RentAccountService accountService;
    @Autowired private RentMaintenanceService maintenanceService;
    @Autowired private PropertyViewPaymentService viewPaymentService;
    @Autowired private AdminConfigService adminConfigService;

    @MockitoBean private KeycloakAdminService keycloakAdminService;

    private String key;

    @BeforeEach
    void stubKeycloakInvites() {
        lenient().when(keycloakAdminService.inviteRentManagerUser(anyString(), anyString()))
                .thenAnswer(invocation -> new KeycloakAdminService.InviteResult(UUID.randomUUID()));
    }

    private ResultActions call(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder b, Object body)
            throws Exception {
        b.header("X-Rent-Access-Key", key);
        if (body != null) {
            b.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
        }
        return mvc.perform(b);
    }

    private JsonNode ok(ResultActions r, int expected) throws Exception {
        String body = r.andReturn().getResponse().getContentAsString();
        assertEquals(expected, r.andReturn().getResponse().getStatus(), body);
        return body.isBlank() ? null : json.readTree(body);
    }

    @Test
    void rentOpsEndToEnd() throws Exception {
        String email = "ops-" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        key = accountService.createAccount(new RentDtos.CreateAccountRequest("Ops Mgr", email, "")).accessKey();

        // property + unit + tenant (activated ~70 days ago → some cycles already overdue)
        JsonNode prop = ok(call(post(BASE + "/properties"), java.util.Map.of(
                "name", "Ops Court", "ownerName", "Owner", "ownerMomo", "0700123456")), 201);
        String pid = prop.get("id").asText();
        assertEquals(5000, prop.get("viewingFeeUgx").asLong());
        assertFalse(prop.get("viewingsPaused").asBoolean());

        JsonNode unit = ok(call(post(BASE + "/properties/" + pid + "/units"), java.util.Map.of(
                "unitNumber", "A1", "monthlyAmount", 100000, "depositAmount", 100000)), 201);
        String uid = unit.get("id").asText();

        JsonNode tenant = ok(call(post(BASE + "/properties/" + pid + "/units/" + uid + "/tenants"), java.util.Map.of(
                "name", "Tina Tenant", "phone", "0700111222",
                "activationDate", LocalDate.now().minusDays(70).toString(), "termMonths", 12)), 201);
        String tid = tenant.get("id").asText();

        ok(call(post(BASE + "/tenant-screening"), java.util.Map.of("nin", "x")), 400);
        JsonNode unknown = ok(call(post(BASE + "/tenant-screening"), java.util.Map.of(
                "nin", "CM000000000000", "propertyId", pid)), 200);
        assertFalse(unknown.get("found").asBoolean());

        JsonNode unit2 = ok(call(post(BASE + "/properties/" + pid + "/units"), java.util.Map.of(
                "unitNumber", "A2", "monthlyAmount", 120000, "depositAmount", 120000)), 201);
        JsonNode screened = ok(call(post(BASE + "/properties/" + pid + "/units/" + unit2.get("id").asText() + "/tenants"),
                java.util.Map.of(
                        "name", "Nia Screened",
                        "phone", "0700333444",
                        "email", "nia@example.com",
                        "nationalIdNumber", "CM-1234 5678 9012",
                        "activationDate", LocalDate.now().minusDays(40).toString(),
                        "termMonths", 12,
                        "prepaidMonths", 1)), 201);
        assertEquals("Nia Screened", screened.get("name").asText());

        JsonNode history = ok(call(post(BASE + "/tenant-screening"), java.util.Map.of(
                "nin", "cm123456789012", "propertyId", pid)), 200);
        assertTrue(history.get("found").asBoolean());
        assertEquals("Nia Screened", history.get("tenantName").asText());
        assertEquals("Ops Court", history.get("propertyName").asText());
        assertEquals("A2", history.get("unitNumber").asText());
        assertEquals("CM123456789012", history.get("nin").asText());
        assertTrue(history.get("charges").size() >= 1);
        assertTrue(history.get("stayCount").asInt() >= 1);

        JsonNode lease = ok(call(get(BASE + "/properties/" + pid + "/units/" + uid + "/lease"), null), 200);
        String leaseId = lease.get("id").asText();

        // reports + collections
        JsonNode report = ok(call(get(BASE + "/reports").param("propertyId", pid), null), 200);
        assertEquals(2, report.get("totalUnits").asInt());
        assertEquals(100.0, report.get("occupancyPct").asDouble());
        assertEquals(2, report.get("activeLeases").asInt());
        assertTrue(report.get("overdueCount").asInt() >= 1);
        assertTrue(report.get("overdueAmount").asLong() >= 100000);
        assertTrue(report.get("agingBuckets").has("61_plus") && report.get("agingBuckets").has("0_30"));
        JsonNode portfolio = ok(call(get(BASE + "/reports"), null), 200);
        assertEquals(1, portfolio.get("propertyCount").asInt());

        JsonNode collections = ok(call(get(BASE + "/collections").param("propertyId", pid), null), 200);
        assertTrue(collections.size() >= 1);
        long chargeId = collections.get(0).get("chargeId").asLong();
        assertTrue(collections.get(0).get("daysPastDue").asLong() > 0);
        JsonNode touched = ok(call(post(BASE + "/properties/" + pid + "/charges/" + chargeId + "/collections-touch"),
                java.util.Map.of("note", "Called, promised Friday")), 200);
        assertEquals("Called, promised Friday", touched.get("collectionsNote").asText());
        assertFalse(touched.get("lastContactedAt").isNull());

        // statement (JSON) for the month the first charge falls in
        String period = collections.get(0).get("dueDate").asText().substring(0, 7);
        JsonNode stmt = ok(call(get(BASE + "/properties/" + pid + "/statement").param("period", period), null), 200);
        assertEquals(period, stmt.get("period").asText());
        assertTrue(stmt.get("rows").size() >= 1);

        // deposit ledger
        JsonNode ledger = ok(call(post(BASE + "/properties/" + pid + "/units/" + uid + "/deposit-ledger"),
                java.util.Map.of("entryType", "RECEIVED", "amount", 100000, "note", "Cash")), 201);
        assertEquals(100000, ledger.get("depositHeld").asLong());
        ledger = ok(call(post(BASE + "/properties/" + pid + "/units/" + uid + "/deposit-ledger"),
                java.util.Map.of("entryType", "DEDUCTION", "amount", 30000, "note", "Damages")), 201);
        assertEquals(70000, ledger.get("depositHeld").asLong());
        ok(call(post(BASE + "/properties/" + pid + "/units/" + uid + "/deposit-ledger"),
                java.util.Map.of("entryType", "REFUND", "amount", 999999)), 400);
        assertEquals(2, ok(call(get(BASE + "/properties/" + pid + "/units/" + uid + "/deposit-ledger"), null), 200)
                .get("entries").size());
        assertEquals(70000, ok(call(get(BASE + "/reports").param("propertyId", pid), null), 200)
                .get("depositsHeld").asLong());

        // checklist
        JsonNode cl = ok(call(get(BASE + "/properties/" + pid + "/leases/" + leaseId + "/checklist")
                .param("type", "MOVE_IN"), null), 200);
        assertEquals(5, cl.get("totalCount").asInt());
        assertTrue(cl.get("items").get(2).get("done").asBoolean(), "deposit item auto-ticked after ledger RECEIVED");
        String clId = cl.get("id").asText();
        String itemId = cl.get("items").get(0).get("id").asText();
        JsonNode cl2 = ok(call(patch(BASE + "/properties/" + pid + "/leases/" + leaseId
                + "/checklist/" + clId + "/items/" + itemId), java.util.Map.of("done", true)), 200);
        assertTrue(cl2.get("items").get(0).get("done").asBoolean());
        assertEquals(clId, ok(call(get(BASE + "/properties/" + pid + "/leases/" + leaseId + "/checklist")
                .param("type", "MOVE_IN"), null), 200).get("id").asText());
        assertEquals(5, ok(call(get(BASE + "/properties/" + pid + "/leases/" + leaseId + "/checklist")
                .param("type", "MOVE_OUT"), null), 200).get("totalCount").asInt());

        // ad-hoc charge
        JsonNode adhoc = ok(call(post(BASE + "/properties/" + pid + "/charges/adhoc"), java.util.Map.of(
                "tenantId", tid, "unitId", uid, "amount", 25000, "chargeType", "UTILITY", "label", "Water Nov")), 201);
        assertEquals("UTILITY", adhoc.get("chargeType").asText());
        assertEquals("Water Nov", adhoc.get("label").asText());
        ok(call(post(BASE + "/properties/" + pid + "/charges/adhoc"), java.util.Map.of(
                "tenantId", tid, "unitId", uid, "amount", 25000, "chargeType", "RENT")), 400);

        // viewing leads
        JsonNode lead = ok(call(post(BASE + "/properties/" + pid + "/viewing-leads"), java.util.Map.of(
                "phone", "0700333444", "name", "Prospect", "unitId", uid)), 201);
        assertEquals("INTERESTED", lead.get("status").asText());
        JsonNode lead2 = ok(call(patch(BASE + "/properties/" + pid + "/viewing-leads/" + lead.get("id").asText()),
                java.util.Map.of("status", "SCHEDULED", "notes", "Sat 10am")), 200);
        assertEquals("SCHEDULED", lead2.get("status").asText());
        assertEquals(1, ok(call(get(BASE + "/properties/" + pid + "/viewing-leads"), null), 200).size());

        // Public viewings (pause + fee) are system settings (admin console only):
        // a manager update must not change them.
        JsonNode updated = ok(call(post(BASE + "/properties/" + pid + "/update"),
                java.util.Map.of("viewingsPaused", true, "viewingFeeUgx", 7000)), 200);
        assertFalse(updated.get("viewingsPaused").asBoolean());
        assertEquals(5000, updated.get("viewingFeeUgx").asLong());
        // Admin pauses viewings platform-wide (admin console Configs > Public Viewings).
        adminConfigService.updateSection("viewings",
                new java.util.HashMap<>(java.util.Map.of("viewingsPaused", true, "viewingFeeUgx", 7000)), "test");
        ApiException paused = assertThrows(ApiException.class, () -> viewPaymentService.initiatePayment(
                prop.get("qrToken").asText(), new RentDtos.InitiatePropertyViewPaymentRequest("0700555666")));
        assertEquals(400, paused.getStatus());
        // Resume + restore default fee so other tests are unaffected.
        adminConfigService.updateSection("viewings",
                new java.util.HashMap<>(java.util.Map.of("viewingsPaused", false, "viewingFeeUgx", 5000)), "test");

        // maintenance kanban
        var req = maintenanceService.submitMaintenanceRequest(unit.get("qrToken").asText(),
                new RentDtos.SubmitMaintenanceRequest("Leaking tap", "Kitchen", "Tina", "0700111222", null));
        JsonNode m = ok(call(patch(BASE + "/properties/" + pid + "/maintenance/" + req.id()), java.util.Map.of(
                "status", "IN_PROGRESS", "priority", "high",
                "assigneeName", "Fixit Bob", "assigneePhone", "0700999888", "boardOrder", 3)), 200);
        assertEquals("IN_PROGRESS", m.get("status").asText());
        assertEquals("HIGH", m.get("priority").asText());
        assertEquals("Fixit Bob", m.get("assigneeName").asText());
        assertEquals("0700999888", m.get("assigneePhone").asText());
        assertEquals(3, m.get("boardOrder").asInt());
        JsonNode legacy = ok(call(post(BASE + "/properties/" + pid + "/maintenance/" + req.id() + "/status"),
                java.util.Map.of("status", "RESOLVED",
                        "assigneeName", "Fixit Bob Jr", "assigneePhone", "0700888777")), 200);
        assertEquals("RESOLVED", legacy.get("status").asText());
        assertEquals("Fixit Bob Jr", legacy.get("assigneeName").asText());
        assertEquals("0700888777", legacy.get("assigneePhone").asText());

        // lease lifecycle: notice → renew → terminate
        JsonNode noticed = ok(call(post(BASE + "/properties/" + pid + "/leases/" + leaseId + "/give-notice"),
                java.util.Map.of(
                        "effectiveDate", LocalDate.now().plusDays(30).toString(),
                        "reason", "Lease ending — unit needed for renovation")), 200);
        assertFalse(noticed.get("noticeGivenAt").isNull());
        assertEquals("Lease ending — unit needed for renovation", noticed.get("noticeReason").asText());
        JsonNode renewed = ok(call(post(BASE + "/properties/" + pid + "/leases/" + leaseId + "/renew"),
                java.util.Map.of("termMonths", 6)), 201);
        assertEquals("ACTIVE", renewed.get("status").asText());
        assertEquals(leaseId, renewed.get("renewedFromLeaseId").asText());
        assertEquals(6, renewed.get("termMonths").asInt());
        String newLeaseId = renewed.get("id").asText();
        assertEquals(newLeaseId, ok(call(get(BASE + "/properties/" + pid + "/units/" + uid + "/lease"), null), 200)
                .get("id").asText());
        JsonNode terminated = ok(call(post(BASE + "/properties/" + pid + "/leases/" + newLeaseId + "/terminate"),
                java.util.Map.of("reason", "Moved out")), 200);
        assertEquals("TERMINATED", terminated.get("status").asText());
        ok(call(get(BASE + "/properties/" + pid + "/units/" + uid + "/lease"), null), 404);
        ok(call(post(BASE + "/properties/" + pid + "/leases/" + newLeaseId + "/terminate"), null), 409);
        assertTrue(ok(call(get(BASE + "/properties/" + pid + "/units"), null), 200)
                .get(0).get("activeTenant").isNull(), "unit freed");

        // staff & roles
        String other = "staff-" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        ok(call(post(BASE + "/properties/" + pid + "/access"), java.util.Map.of("email", other, "role", "MANAGER")), 201);
        JsonNode patched = ok(call(patch(BASE + "/properties/" + pid + "/access"),
                java.util.Map.of("email", other, "role", "OWNER")), 200);
        assertEquals("OWNER", patched.get("role").asText());
        ok(call(post(BASE + "/properties/" + pid + "/access/revoke"), java.util.Map.of("email", other)), 204);
        ok(call(delete(BASE + "/properties/" + pid + "/access").param("email", other), null), 404);
        ok(call(delete(BASE + "/properties/" + pid + "/access").param("email", email), null), 409); // last manager
    }
}
