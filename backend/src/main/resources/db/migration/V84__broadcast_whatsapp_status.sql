-- WhatsApp delivery / read tracking for property broadcasts (Meta Cloud API status webhooks)

ALTER TABLE property_broadcast_receipts
    ADD COLUMN IF NOT EXISTS whatsapp_message_id VARCHAR(128),
    ADD COLUMN IF NOT EXISTS whatsapp_status VARCHAR(16),
    ADD COLUMN IF NOT EXISTS whatsapp_delivered_at TIMESTAMP,
    ADD COLUMN IF NOT EXISTS whatsapp_read_at TIMESTAMP;

CREATE INDEX IF NOT EXISTS idx_broadcast_receipts_wamid
    ON property_broadcast_receipts(whatsapp_message_id);

COMMENT ON COLUMN property_broadcast_receipts.whatsapp_status IS 'SENT, DELIVERED, READ or FAILED (from Meta webhook)';
