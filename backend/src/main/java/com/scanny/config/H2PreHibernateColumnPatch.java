package com.scanny.config;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.Collections;
import javax.sql.DataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.jdbc.init.DataSourceScriptDatabaseInitializer;
import org.springframework.boot.sql.init.DatabaseInitializationMode;
import org.springframework.boot.sql.init.DatabaseInitializationSettings;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;

/**
 * H2 file DBs skip Flyway. Hibernate {@code ddl-auto=update} cannot add
 * {@code NOT NULL} columns to populated tables (copy-table fails with NULLs).
 * Patch those columns with defaults BEFORE EntityManagerFactory starts so
 * Hibernate's ALTER becomes a no-op.
 */
@Configuration
@Profile({"h2", "test"})
public class H2PreHibernateColumnPatch {

    private static final Logger log = LoggerFactory.getLogger(H2PreHibernateColumnPatch.class);

    @Bean
    @Order(Integer.MIN_VALUE + 1)
    public DataSourceScriptDatabaseInitializer h2NotNullColumnPatcher(DataSource dataSource) {
        try (Connection conn = dataSource.getConnection();
                Statement stmt = conn.createStatement()) {
            ensureColumn(stmt, "platform_broadcasts", "target_audience",
                    "VARCHAR(32) NOT NULL DEFAULT 'MERCHANTS'");
            ensureColumn(stmt, "property_broadcasts", "target_audience",
                    "VARCHAR(32) NOT NULL DEFAULT 'ALL'");
            ensureColumn(stmt, "property_broadcasts", "target_units",
                    "VARCHAR(2000)");
            // Avoid Hibernate ALTER ... SET DATA TYPE ... DEFAULT (invalid on H2)
            ensureColumn(stmt, "orders", "payment_method",
                    "VARCHAR(16) NOT NULL DEFAULT 'MOMO'");
            ensureColumn(stmt, "orders", "cogs_total",
                    "INTEGER NOT NULL DEFAULT 0");
            // Rent ops features (V72): NOT NULL columns on tables that may already hold rows
            ensureColumn(stmt, "rent_properties", "viewings_paused",
                    "BOOLEAN NOT NULL DEFAULT FALSE");
            ensureColumn(stmt, "rent_properties", "viewing_fee_ugx",
                    "BIGINT NOT NULL DEFAULT 5000");
            // Management fee & Koddly platform cut (V91): NOT NULL on populated tables
            ensureColumn(stmt, "rent_properties", "management_fee_percent",
                    "DOUBLE PRECISION NOT NULL DEFAULT 0");
            ensureColumn(stmt, "rent_payments", "management_fee_amount",
                    "BIGINT NOT NULL DEFAULT 0");
            ensureColumn(stmt, "rent_payments", "platform_cut_amount",
                    "BIGINT NOT NULL DEFAULT 0");
            // Security deposit management fee & Koddly platform cut (V92)
            ensureColumn(stmt, "rent_deposit_ledger", "management_fee_amount",
                    "BIGINT NOT NULL DEFAULT 0");
            ensureColumn(stmt, "rent_deposit_ledger", "platform_cut_amount",
                    "BIGINT NOT NULL DEFAULT 0");
            ensureColumn(stmt, "rent_maintenance_requests", "board_order",
                    "INTEGER NOT NULL DEFAULT 0");
            ensureColumn(stmt, "rent_charges", "charge_type",
                    "VARCHAR(16) NOT NULL DEFAULT 'RENT'");
            // Rent account KYC / commission payout (V81): NOT NULL on populated accounts
            ensureColumn(stmt, "rent_accounts", "payout_type",
                    "VARCHAR(20) NOT NULL DEFAULT 'MOBILE_MONEY'");
            ensureColumn(stmt, "rent_accounts", "commission_percent",
                    "INTEGER NOT NULL DEFAULT 0");
            ensureColumn(stmt, "rent_accounts", "contact_name", "VARCHAR(255)");
            ensureColumn(stmt, "rent_accounts", "national_id_number", "VARCHAR(32)");
            ensureColumn(stmt, "rent_accounts", "business_registration_number", "VARCHAR(64)");
            ensureColumn(stmt, "rent_accounts", "business_address", "VARCHAR(512)");
            ensureColumn(stmt, "rent_accounts", "city", "VARCHAR(128)");
            ensureColumn(stmt, "rent_accounts", "momo_provider", "VARCHAR(32)");
            ensureColumn(stmt, "rent_accounts", "momo_number", "VARCHAR(64)");
            ensureColumn(stmt, "rent_accounts", "momo_account_name", "VARCHAR(255)");
            ensureColumn(stmt, "rent_accounts", "bank_name", "VARCHAR(100)");
            ensureColumn(stmt, "rent_accounts", "bank_account_number", "VARCHAR(64)");
            ensureColumn(stmt, "rent_accounts", "bank_account_name", "VARCHAR(255)");
            ensureColumn(stmt, "rent_accounts", "bank_branch", "VARCHAR(100)");
            ensureColumn(stmt, "rent_accounts", "kyc_notes", "CLOB");
            // CRM overlay (V79): NOT NULL on populated businesses
            ensureColumn(stmt, "businesses", "google_review_url",
                    "VARCHAR(2000) NOT NULL DEFAULT ''");
            // Rent P0 (V89): platform fee + notification delivery status on populated tables
            ensureColumn(stmt, "rent_payments", "platform_fee_amount",
                    "BIGINT NOT NULL DEFAULT 0");
            ensureColumn(stmt, "rent_notifications", "delivery_status",
                    "VARCHAR(16) NOT NULL DEFAULT 'PENDING'");
            ensureColumn(stmt, "rent_notifications", "last_error", "CLOB");
            ensureColumn(stmt, "rent_lease_reminders", "delivery_status",
                    "VARCHAR(16) NOT NULL DEFAULT 'PENDING'");
            ensureColumn(stmt, "rent_lease_reminders", "last_error", "CLOB");
            // Late-fee period labels exceed YYYY-MM (e.g. 2026-11-LATE_FEE-123)
            widenVarchar(stmt, "rent_charges", "period_label", 64);
            // Merchant low-level KYC (V93)
            ensureColumn(stmt, "merchants", "owner_name", "VARCHAR(255)");
            ensureColumn(stmt, "merchants", "id_type", "VARCHAR(32)");
            ensureColumn(stmt, "merchants", "national_id_number", "VARCHAR(64)");
            ensureColumn(stmt, "merchants", "business_city", "VARCHAR(128)");
            ensureColumn(stmt, "merchants", "business_registration_number", "VARCHAR(64)");
            ensureColumn(stmt, "merchants", "kyc_notes", "CLOB");
            // Standalone recipes + mandatory food costing (V94)
            ensureColumn(stmt, "recipe_lines", "recipe_id", "VARCHAR(64)");
            if (tableExists(stmt, "recipe_lines")) {
                try {
                    stmt.execute("ALTER TABLE recipe_lines ALTER COLUMN catalog_item_id SET NULL");
                } catch (Exception ignored) {
                    // already nullable or column not yet created
                }
                stmt.executeUpdate("DELETE FROM recipe_lines WHERE recipe_id IS NULL");
            }
            ensureColumn(stmt, "catalog_items", "recipe_id", "VARCHAR(64)");
            ensureColumn(stmt, "catalog_items", "assumed_production_cost", "INTEGER");
            // Sub-recipes / prep batches (V95)
            ensureColumn(stmt, "recipes", "output_ingredient_id", "VARCHAR(64)");
            if (tableExists(stmt, "catalog_items")) {
                int removed = stmt.executeUpdate(
                        "DELETE FROM catalog_items " +
                        "WHERE (item_kind = 'FOOD' OR item_kind IS NULL) " +
                        "AND recipe_id IS NULL " +
                        "AND (assumed_production_cost IS NULL OR assumed_production_cost <= 0)");
                if (removed > 0) {
                    log.info("[H2PreHibernateColumnPatch] Deleted {} un-costed FOOD catalog item(s) (V94)", removed);
                }
            }
            log.info("[H2PreHibernateColumnPatch] Ensured broadcast + order + rent ops + CRM + rent account + V89 + merchant KYC + V94 recipe/costing columns before Hibernate");
        } catch (Exception e) {
            throw new RuntimeException("Failed to patch H2 NOT NULL columns before Hibernate", e);
        }

        DatabaseInitializationSettings settings = new DatabaseInitializationSettings();
        settings.setMode(DatabaseInitializationMode.NEVER);
        settings.setSchemaLocations(Collections.emptyList());
        return new DataSourceScriptDatabaseInitializer(dataSource, settings);
    }

    private static void ensureColumn(Statement stmt, String table, String column, String definition)
            throws Exception {
        if (!tableExists(stmt, table)) {
            return;
        }
        if (columnExists(stmt, table, column)) {
            return;
        }
        stmt.execute("ALTER TABLE " + table + " ADD COLUMN " + column + " " + definition);
        log.info("[H2PreHibernateColumnPatch] Added {}.{}", table, column);
    }

    private static boolean tableExists(Statement stmt, String table) throws Exception {
        try (ResultSet rs = stmt.executeQuery(
                "SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE UPPER(TABLE_NAME) = UPPER('"
                        + table + "')")) {
            rs.next();
            return rs.getInt(1) > 0;
        }
    }

    private static boolean columnExists(Statement stmt, String table, String column) throws Exception {
        try (ResultSet rs = stmt.executeQuery(
                "SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE UPPER(TABLE_NAME) = UPPER('"
                        + table + "') AND UPPER(COLUMN_NAME) = UPPER('" + column + "')")) {
            rs.next();
            return rs.getInt(1) > 0;
        }
    }

    private static void widenVarchar(Statement stmt, String table, String column, int minLength)
            throws Exception {
        if (!tableExists(stmt, table) || !columnExists(stmt, table, column)) {
            return;
        }
        try (ResultSet rs = stmt.executeQuery(
                "SELECT CHARACTER_MAXIMUM_LENGTH FROM INFORMATION_SCHEMA.COLUMNS WHERE UPPER(TABLE_NAME) = UPPER('"
                        + table + "') AND UPPER(COLUMN_NAME) = UPPER('" + column + "')")) {
            if (!rs.next()) {
                return;
            }
            long current = rs.getLong(1);
            if (!rs.wasNull() && current >= minLength) {
                return;
            }
        }
        stmt.execute("ALTER TABLE " + table + " ALTER COLUMN " + column + " VARCHAR(" + minLength + ")");
        log.info("[H2PreHibernateColumnPatch] Widened {}.{} to VARCHAR({})", table, column, minLength);
    }
}
