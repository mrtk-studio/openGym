// The food diary's data (docs/FORK_ARCHITECTURE.md, "Food diary"). It lives beside the profile
// document, never in it: one document per month of entries and one, `main`, for everything else.

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snacks'] as const
export type MealId = (typeof MEALS)[number]

/** The eight values kept, in the order cnf.json stores them. Grams, except kcal and sodium (mg). */
export const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fat', 'fibre', 'sugar', 'satFat', 'sodium'] as const
export type Nutrient = (typeof NUTRIENTS)[number]
/** null is "nobody knows", and is never counted or shown as 0. */
export type Values = Record<Nutrient, number | null>

/** A way to measure a food. `g` is what one of it weighs. The gram itself is no unit: see GRAM. */
export interface Unit { en: string; fr?: string; g: number }

/** `cnf` the Canadian Nutrient File, `own` typed from a label, `off` Open Food Facts, `quick` no food. */
export type Source = 'cnf' | 'own' | 'off' | 'quick'

/** What an entry keeps of its food, so a food corrected later never changes a past day. */
export interface FoodCopy {
  src: Source
  /** Names the food in its source. Absent on a quick entry. */
  ref?: string
  name: string
  nameFr?: string
  brand?: string
  /** Per 100 g; of a quick entry, the whole thing. */
  v: Values
}

/** `unit` absent means grams. Quick entries have no amount. */
export interface Amount { q: number; unit?: Unit }

/** Everything stored carries when it was last edited (`t`); `gone` is a deletion that has to hold. */
export interface Stamp { t: number }
export interface Gone extends Stamp { gone: true }

export interface Entry extends FoodCopy, Stamp { d: string; meal: MealId; at: number; amount?: Amount }
export type EntryDraft = Omit<Entry, 't' | 'at'>

export interface SavedItem extends FoodCopy { amount?: Amount }
export interface SavedMeal extends Stamp { kind: 'meal'; name: string; items: SavedItem[] }

/** A food that is this person's: typed from a label or looked up. Its id in `main` is its `ref`. */
export interface KeptFood extends FoodCopy, Stamp { kind: 'food'; ref: string; units: Unit[]; ml?: number }

/** An item a newer version wrote is kept as it is, whatever it holds. */
export interface Unknown extends Stamp { kind?: string; [key: string]: unknown }
export type Item = Entry | SavedMeal | KeptFood | Gone | Unknown

export interface FoodDoc { items: Record<string, Item> }
/** Document id (`2026-12`, `main`) to document. */
export type FoodDocs = Record<string, FoodDoc>

/** A food as search and the amount screen see it. */
export interface Food extends FoodCopy {
  ref: string
  units: Unit[]
  /** What one millilitre weighs, where the source says. */
  ml?: number
  /** Where a first use starts. */
  start: Amount
}
