-- Automatic overdue reminders: remember which rent charge triggered a broadcast
-- so each overdue charge is notified exactly once and its delivery status can be shown.
ALTER TABLE property_broadcasts ADD COLUMN source_charge_id BIGINT;
CREATE INDEX idx_property_broadcasts_source_charge ON property_broadcasts (source_charge_id);
