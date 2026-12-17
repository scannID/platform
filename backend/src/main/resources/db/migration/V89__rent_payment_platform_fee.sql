-- Platform fee charged to the tenant on top of rent (not applied to the charge balance).
ALTER TABLE rent_payments
    ADD COLUMN IF NOT EXISTS platform_fee_amount BIGINT NOT NULL DEFAULT 0;

-- Late-fee period labels are longer than "YYYY-MM" (e.g. 2026-11-LATE_FEE-123).
ALTER TABLE rent_charges
    ALTER COLUMN period_label TYPE VARCHAR(64);

-- Delivery status for rent reminder notifications (SENT / FAILED / PENDING).
ALTER TABLE rent_notifications
    ADD COLUMN IF NOT EXISTS delivery_status VARCHAR(16) NOT NULL DEFAULT 'PENDING';

ALTER TABLE rent_notifications
    ADD COLUMN IF NOT EXISTS last_error TEXT;

ALTER TABLE rent_lease_reminders
    ADD COLUMN IF NOT EXISTS delivery_status VARCHAR(16) NOT NULL DEFAULT 'PENDING';

ALTER TABLE rent_lease_reminders
    ADD COLUMN IF NOT EXISTS last_error TEXT;
