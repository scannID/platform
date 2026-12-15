/** Inventory units of measure for food & drinks. Codes must match backend allowlist. */

export type IngredientUnitCode =
  | 'kg'
  | 'g'
  | 'L'
  | 'ml'
  | 'cl'
  | 'tbsp'
  | 'tsp'
  | 'pcs'
  | 'portion'
  | 'bottle'
  | 'can'
  | 'crate'
  | 'pack'
  | 'case'
  | 'dozen'
  | 'bag'
  | 'bunch'
  | 'scoop'
  | 'shot'
  | 'glass'
  | 'cup'

export type UnitGroup = 'Weight' | 'Volume' | 'Count / pack'

export interface UnitOption {
  code: IngredientUnitCode
  label: string
  group: UnitGroup
}

/** Grouped options for the add-ingredient unit picker. */
export const UNIT_OPTIONS: UnitOption[] = [
  { code: 'kg', label: 'kg — kilogram', group: 'Weight' },
  { code: 'g', label: 'g — gram', group: 'Weight' },
  { code: 'L', label: 'L — litre', group: 'Volume' },
  { code: 'ml', label: 'ml — millilitre', group: 'Volume' },
  { code: 'cl', label: 'cl — centilitre', group: 'Volume' },
  { code: 'tbsp', label: 'tbsp — tablespoon', group: 'Volume' },
  { code: 'tsp', label: 'tsp — teaspoon', group: 'Volume' },
  { code: 'pcs', label: 'pcs — piece', group: 'Count / pack' },
  { code: 'portion', label: 'portion', group: 'Count / pack' },
  { code: 'bottle', label: 'bottle', group: 'Count / pack' },
  { code: 'can', label: 'can', group: 'Count / pack' },
  { code: 'crate', label: 'crate', group: 'Count / pack' },
  { code: 'pack', label: 'pack', group: 'Count / pack' },
  { code: 'case', label: 'case', group: 'Count / pack' },
  { code: 'dozen', label: 'dozen', group: 'Count / pack' },
  { code: 'bag', label: 'bag', group: 'Count / pack' },
  { code: 'bunch', label: 'bunch', group: 'Count / pack' },
  { code: 'scoop', label: 'scoop', group: 'Count / pack' },
  { code: 'shot', label: 'shot', group: 'Count / pack' },
  { code: 'glass', label: 'glass', group: 'Count / pack' },
  { code: 'cup', label: 'cup', group: 'Count / pack' },
]

export const UNIT_GROUPS: UnitGroup[] = ['Weight', 'Volume', 'Count / pack']

export const MASS_UNITS = ['kg', 'g'] as const
export const VOLUME_UNITS = ['L', 'ml', 'cl', 'tbsp', 'tsp'] as const

/** Built-in conversion factors for recipe yield hints (toUnit = fromQty × factor). */
export const UNIT_CONV_FACTORS: Record<string, number> = {
  'kg:g': 1000,
  'g:kg': 0.001,
  'L:ml': 1000,
  'ml:L': 0.001,
  'L:cl': 100,
  'cl:L': 0.01,
  'ml:cl': 0.1,
  'cl:ml': 10,
  'tbsp:ml': 15,
  'ml:tbsp': 1 / 15,
  'tsp:ml': 5,
  'ml:tsp': 0.2,
  'tbsp:tsp': 3,
  'tsp:tbsp': 1 / 3,
  'L:tbsp': 1000 / 15,
  'tbsp:L': 0.015,
  'L:tsp': 200,
  'tsp:L': 0.005,
  'cl:tbsp': 100 / 15,
  'tbsp:cl': 0.15,
  'cl:tsp': 20,
  'tsp:cl': 0.05,
  'dozen:pcs': 12,
  'pcs:dozen': 1 / 12,
}

/** Same-family built-in units (no custom factor needed). */
export function compatibleUnitsFor(unit: string): string[] {
  if ((MASS_UNITS as readonly string[]).includes(unit)) return [...MASS_UNITS]
  if ((VOLUME_UNITS as readonly string[]).includes(unit)) return [...VOLUME_UNITS]
  if (unit === 'dozen' || unit === 'pcs') return ['pcs', 'dozen']
  return [unit]
}

/** All inventory units — recipes may use any UOM when a conversion is defined. */
export function allRecipeUnits(): string[] {
  return UNIT_OPTIONS.map((u) => u.code)
}

/** True when recipe unit ≠ stock unit and there is no built-in factor. */
export function needsCustomConversion(lineUnit: string, stockUnit: string): boolean {
  if (!lineUnit || !stockUnit || lineUnit === stockUnit) return false
  return UNIT_CONV_FACTORS[`${lineUnit}:${stockUnit}`] == null
}

/** Factor to convert qty in fromUnit → toUnit (built-in only). */
export function builtInFactor(fromUnit: string, toUnit: string): number | null {
  if (!fromUnit || !toUnit) return null
  if (fromUnit === toUnit) return 1
  const f = UNIT_CONV_FACTORS[`${fromUnit}:${toUnit}`]
  return typeof f === 'number' ? f : null
}
