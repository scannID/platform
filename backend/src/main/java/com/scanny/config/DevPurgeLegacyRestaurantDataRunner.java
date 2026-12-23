package com.scanny.config;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * One-time idempotent cleanup for local H2 dev:
 * Removes legacy pre-COGS orders/transactions across all businesses EXCEPT "qty-bites"
 * (Qty Bites), without deleting any restaurant/business accounts.
 *
 * Uses a fixed cutoff timestamp (2026-12-22T00:00:00Z) plus "demo-ord-%" IDs so all
 * newly placed orders at any restaurant remain untouched on future restarts.
 */
@Component
@Profile("h2")
@Order(4)
public class DevPurgeLegacyRestaurantDataRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DevPurgeLegacyRestaurantDataRunner.class);
    private static final String KEEP_BUSINESS_ID = "qty-bites";
    private static final Timestamp LEGACY_CUTOFF = Timestamp.from(Instant.parse("2026-12-22T00:00:00Z"));

    private final JdbcTemplate jdbc;

    public DevPurgeLegacyRestaurantDataRunner(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        List<String> legacyOrderIds = jdbc.queryForList(
                "SELECT id FROM orders WHERE (business_id <> ? AND created_at < ?) OR id LIKE 'demo-ord-%'",
                String.class,
                KEEP_BUSINESS_ID,
                LEGACY_CUTOFF
        );
        if (legacyOrderIds.isEmpty()) {
            return;
        }

        String placeholders = String.join(",", legacyOrderIds.stream().map(id -> "?").toList());
        Object[] idArgs = legacyOrderIds.toArray();

        // Clean child/related tables safely (ignore if a table doesn't exist in H2)
        safeDelete("DELETE FROM order_line_items WHERE order_id IN (" + placeholders + ")", idArgs);
        safeDelete("DELETE FROM order_split_payments WHERE order_id IN (" + placeholders + ")", idArgs);
        safeDelete("DELETE FROM order_feedback WHERE order_id IN (" + placeholders + ")", idArgs);
        safeDelete("DELETE FROM table_session_orders WHERE order_id IN (" + placeholders + ")", idArgs);
        safeDelete("DELETE FROM financial_ledger_entries WHERE order_id IN (" + placeholders + ")", idArgs);
        safeDelete("DELETE FROM receipts WHERE order_id IN (" + placeholders + ")", idArgs);
        safeDelete("DELETE FROM efris_submissions WHERE order_id IN (" + placeholders + ")", idArgs);
        safeDelete("DELETE FROM crm_offer_redemptions WHERE order_id IN (" + placeholders + ")", idArgs);
        safeDelete("DELETE FROM crm_loyalty_ledger_entries WHERE order_id IN (" + placeholders + ")", idArgs);
        safeDelete("DELETE FROM stock_movements WHERE order_id IN (" + placeholders + ")", idArgs);
        safeDelete("DELETE FROM payment_intents WHERE order_id IN (" + placeholders + ")", idArgs);
        safeDelete("DELETE FROM payments WHERE order_id IN (" + placeholders + ")", idArgs);

        // Clean double-entry accounting entries tied to these legacy orders
        safeDelete(
                "DELETE FROM accounting.journal_lines WHERE journal_entry_id IN ("
                        + "SELECT id FROM accounting.journal_entries WHERE source_event_id IN (" + placeholders + "))",
                idArgs
        );
        safeDelete(
                "DELETE FROM accounting.journal_entries WHERE source_event_id IN (" + placeholders + ")",
                idArgs
        );

        int deleted = jdbc.update("DELETE FROM orders WHERE id IN (" + placeholders + ")", idArgs);
        log.info("Purged {} legacy restaurant orders (kept {} and all businesses intact).", deleted, KEEP_BUSINESS_ID);
    }

    private void safeDelete(String sql, Object[] args) {
        try {
            jdbc.update(sql, args);
        } catch (Exception ignored) {
            // Table or column may not exist in all dev schemas
        }
    }
}
