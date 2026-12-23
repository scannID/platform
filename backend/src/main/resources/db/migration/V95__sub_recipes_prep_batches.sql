-- Sub-recipes / prep batches: allow a recipe to produce an intermediate ingredient
ALTER TABLE recipes
    ADD COLUMN IF NOT EXISTS output_ingredient_id VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_recipes_output_ingredient
    ON recipes(output_ingredient_id);
