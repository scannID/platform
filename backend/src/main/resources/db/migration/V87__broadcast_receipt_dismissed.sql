-- Separate "seen" (read_at, set as soon as the tenant opens the message) from
-- "dismissed" (dismissed_at, set only when the tenant taps to dismiss it).
-- Previously read_at doubled as dismissal, so already-read rows count as dismissed.
ALTER TABLE property_broadcast_receipts ADD COLUMN dismissed_at TIMESTAMP;
UPDATE property_broadcast_receipts SET dismissed_at = read_at WHERE read_at IS NOT NULL;
