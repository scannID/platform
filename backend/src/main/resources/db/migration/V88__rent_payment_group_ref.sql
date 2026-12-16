-- One mobile-money prompt can now pay several rent periods at once (arrears plus
-- advance months): one rent_payments row per charge, tied together by this ref.
ALTER TABLE rent_payments ADD COLUMN payment_group_ref VARCHAR(128);
CREATE INDEX idx_rent_payments_group_ref ON rent_payments (payment_group_ref);
