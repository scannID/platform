-- Expand inventory units for food & drinks (volume kitchen measures + pack/count).
-- Ingredient.unit VARCHAR(16) already allows these codes; this seeds conversions.

INSERT INTO unit_conversions (from_unit, to_unit, factor) VALUES
    -- Volume family extras (cl, tbsp, tsp) — metric kitchen / bar measures
    ('L',    'cl',   100.0),
    ('cl',   'L',    0.01),
    ('ml',   'cl',   0.1),
    ('cl',   'ml',   10.0),
    ('tbsp', 'ml',   15.0),
    ('ml',   'tbsp', 0.06666667),
    ('tsp',  'ml',   5.0),
    ('ml',   'tsp',  0.2),
    ('tbsp', 'tsp',  3.0),
    ('tsp',  'tbsp', 0.33333333),
    ('L',    'tbsp', 66.66666667),
    ('tbsp', 'L',    0.015),
    ('L',    'tsp',  200.0),
    ('tsp',  'L',    0.005),
    ('cl',   'tbsp', 6.66666667),
    ('tbsp', 'cl',   0.15),
    ('cl',   'tsp',  20.0),
    ('tsp',  'cl',   0.05),
    -- Count: dozen ↔ pieces
    ('dozen', 'pcs', 12.0),
    ('pcs',   'dozen', 0.08333333)
ON CONFLICT (from_unit, to_unit) DO NOTHING;
