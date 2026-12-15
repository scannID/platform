import type { Business } from '../api/types'

/** Default food menu groups (hotel/restaurant). Kept out of the Rooms catalog. */
export const FOOD_MENU_DEFAULTS = ['Meals', 'Drinks', 'Bites', 'Sides', 'Desserts'] as const

/** Built-in lodging buckets. */
export const LODGING_CATEGORY_DEFAULTS = ['Rooms', 'Suites'] as const

export function businessCategories(business: Business): string[] {
  if (business.categories?.length) {
    return business.categories
  }
  return [...new Set((business.items ?? []).map((item) => item.category).filter(Boolean))]
}

/** Categories for Food catalog / food item form (never Rooms/Suites). */
export function foodCategories(business: Business): string[] {
  return businessCategories(business).filter(
    (cat) => !(LODGING_CATEGORY_DEFAULTS as readonly string[]).includes(cat),
  )
}

/**
 * Categories for Rooms catalog / lodging item form.
 * Always includes Rooms & Suites, plus any custom names that are not food menu defaults.
 */
export function lodgingCategories(business: Business, current?: string): string[] {
  const foodDefaults = new Set<string>(FOOD_MENU_DEFAULTS)
  const customs = businessCategories(business).filter(
    (cat) =>
      !(LODGING_CATEGORY_DEFAULTS as readonly string[]).includes(cat) && !foodDefaults.has(cat),
  )
  const merged = [...LODGING_CATEGORY_DEFAULTS, ...customs, current].filter(Boolean) as string[]
  return [...new Set(merged)]
}
