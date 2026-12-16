-- A lease is ACTIVE the moment a tenant is assigned; there is no waiting state.
UPDATE rent_leases SET status = 'ACTIVE' WHERE status = 'PENDING';
