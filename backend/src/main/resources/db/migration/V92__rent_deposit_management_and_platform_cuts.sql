-- Snapshot manager management fee and Koddly platform cut on security deposits received,
-- so every dime collected (initial prepaid rent, security deposits, and ongoing rent)
-- follows the same management-fee and platform-share rule.
ALTER TABLE rent_deposit_ledger
    ADD COLUMN IF NOT EXISTS management_fee_amount BIGINT NOT NULL DEFAULT 0;

ALTER TABLE rent_deposit_ledger
    ADD COLUMN IF NOT EXISTS platform_cut_amount BIGINT NOT NULL DEFAULT 0;
