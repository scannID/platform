-- Standalone recipes library + mandatory food item costing (recipe OR assumed production cost)
-- Also clears legacy un-costed FOOD catalog items so every food item connects to COGS & accounting.

CREATE TABLE IF NOT EXISTS recipes (
    id              VARCHAR(64) PRIMARY KEY,
    business_id     VARCHAR(64) NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    name            VARCHAR(255) NOT NULL,
    description     TEXT NOT NULL DEFAULT '',
    yield_portions  NUMERIC(10, 2) NOT NULL DEFAULT 1,
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_recipes_business ON recipes (business_id);

-- Decouple recipe_lines from catalog_items and attach them to standalone recipes
ALTER TABLE recipe_lines
    ADD COLUMN IF NOT EXISTS recipe_id VARCHAR(64) REFERENCES recipes(id) ON DELETE CASCADE;

ALTER TABLE recipe_lines
    ALTER COLUMN catalog_item_id DROP NOT NULL;

-- Drop legacy item-bound recipe lines (they belonged to un-reciped / wiped food items)
DELETE FROM recipe_lines WHERE recipe_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_recipe_lines_recipe_version
    ON recipe_lines (recipe_id, effective_from, effective_to);

-- Attach recipe or assumed production cost to catalog_items
ALTER TABLE catalog_items
    ADD COLUMN IF NOT EXISTS recipe_id VARCHAR(64) REFERENCES recipes(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS assumed_production_cost INTEGER;

CREATE INDEX IF NOT EXISTS idx_catalog_items_recipe ON catalog_items (recipe_id);

-- Delete all existing FOOD items from catalog so every new food item is created with a recipe or assumed cost
DELETE FROM catalog_items WHERE item_kind = 'FOOD' OR item_kind IS NULL;
