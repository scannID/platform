-- Property management fee % (set by manager/3rd party) and snapshotted management cut + Koddly platform deduction per rent payment.

ALTER TABLE rent_properties
    ADD COLUMN IF NOT EXISTS management_fee_percent DOUBLE PRECISION NOT NULL DEFAULT 0;

ALTER TABLE rent_payments
    ADD COLUMN IF NOT EXISTS management_fee_amount BIGINT NOT NULL DEFAULT 0;

ALTER TABLE rent_payments
    ADD COLUMN IF NOT EXISTS platform_cut_amount BIGINT NOT NULL DEFAULT 0;
