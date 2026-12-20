-- V93: Low-level KYC fields on merchants for admin-onboarded merchant accounts.

ALTER TABLE merchants
    ADD COLUMN IF NOT EXISTS owner_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS id_type VARCHAR(32),
    ADD COLUMN IF NOT EXISTS national_id_number VARCHAR(64),
    ADD COLUMN IF NOT EXISTS business_city VARCHAR(128),
    ADD COLUMN IF NOT EXISTS business_registration_number VARCHAR(64),
    ADD COLUMN IF NOT EXISTS kyc_notes TEXT;
