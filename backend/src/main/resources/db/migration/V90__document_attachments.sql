-- Polymorphic document attachments (invoices, delivery notes, signed leases, vouchers, credit/debit notes, etc.)
-- attached directly to existing domain records rather than a separate standalone vault.

CREATE TABLE IF NOT EXISTS document_attachments (
    id           VARCHAR(36)  NOT NULL PRIMARY KEY,
    entity_type  VARCHAR(32)  NOT NULL,
    entity_id    VARCHAR(64)  NOT NULL,
    doc_type     VARCHAR(32)  NOT NULL,
    file_name    VARCHAR(255) NOT NULL,
    mime_type    VARCHAR(128) NOT NULL,
    file_size    BIGINT       NOT NULL,
    storage_key  VARCHAR(512) NOT NULL,
    note         VARCHAR(500),
    uploaded_by  VARCHAR(255) NOT NULL,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_document_attachments_entity
    ON document_attachments (entity_type, entity_id, created_at DESC);
