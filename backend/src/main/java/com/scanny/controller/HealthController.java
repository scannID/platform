package com.scanny.controller;

import java.sql.Connection;
import java.util.LinkedHashMap;
import java.util.Map;
import javax.sql.DataSource;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HealthController {

    private final DataSource dataSource;

    public HealthController(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    /** Cheap liveness probe: the process is up and answering. */
    @GetMapping({"/health", "/api/health"})
    public Map<String, Object> health() {
        return Map.of("ok", true, "service", "scanny-backend");
    }

    /**
     * Readiness probe used by the dashboard's LIVE badge: 200 only when the app can
     * actually reach its database, 503 otherwise.
     */
    @GetMapping({"/health/ready", "/api/health/ready"})
    public ResponseEntity<Map<String, Object>> ready() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("service", "scanny-backend");
        boolean dbUp;
        try (Connection c = dataSource.getConnection()) {
            dbUp = c.isValid(2);
        } catch (Exception e) {
            dbUp = false;
        }
        body.put("database", dbUp ? "UP" : "DOWN");
        body.put("ok", dbUp);
        return dbUp ? ResponseEntity.ok(body) : ResponseEntity.status(503).body(body);
    }
}