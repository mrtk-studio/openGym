// Reading the diary: a day, what is usually eaten, and how a food and an amount are written.
import { fold } from './catalogue.ts'
import { docIdOf, isGone, MAIN } from './doc.ts'
import { MEALS } from './types.ts'
import { keptFoods } from './kept.ts'
import { scaled } from './values.ts'
import type { Kept } from './kept.ts'
import type { Amount, Entry, FoodCopy, FoodDocs, Item, MealId, SavedItem, SavedMeal } from './types.ts'

export interface Logged { id: string; entry: Entry }
export interface Saved { id: string; meal: SavedMeal }

/** Another version may have written something this one cannot read: that stays stored, unseen. */
function isEntry(x: Item): x is Entry {
  const e = x as Partial<Entry> & { kind?: unknown }
  return !isGone(x) && e.kind === undefined && typeof e.d === 'string' && typeof e.name === 'string' &&
    MEALS.includes(e.meal as MealId) && !!e.v && typeof e.v === 'object' && (!e.amount || Number.isFinite(e.amount.q))
}
const entriesIn = (docs: FoodDocs, id: string): Logged[] =>
  Object.entries(docs[id]?.items ?? {}).flatMap(([id, x]) => (isEntry(x) ? [{ id, entry: x }] : []))
const all = (docs: FoodDocs) => Object.keys(docs).filter(id => id !== MAIN).flatMap(id => entriesIn(docs, id))

/** What was logged that day, as it was logged. */
export const dayOf = (docs: FoodDocs, day: string): Logged[] =>
  entriesIn(docs, docIdOf(day)).filter(x => x.entry.d === day)
    .sort((a, b) => (a.entry.at || 0) - (b.entry.at || 0) || (a.id < b.id ? -1 : 1))

export const hasEntries = (docs: FoodDocs) => Object.keys(docs).some(id => id !== MAIN && Object.values(docs[id]!.items).some(isEntry))

export function shiftDay(day: string, by: number): string {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + by)
  return d.toISOString().slice(0, 10)
}

/** The same food logged twice has the same key. A quick entry goes by its name. */
export const keyOf = (f: FoodCopy) => f.ref ?? 'quick:' + fold(f.name.trim())
/** A food as an entry has it, without the day it was eaten. */
const itemOf = ({ src, ref, name, nameFr, brand, v, amount }: Entry): SavedItem =>
  ({ src, ...(ref && { ref }), name, ...(nameFr && { nameFr }), ...(brand && { brand }), v, ...(amount && { amount }) })
/** The same with the food's values as they are known today: what was corrected is not eaten again. */
export const todays = (item: SavedItem, kept: Kept): SavedItem => {
  const food = kept.find(item.ref)
  if (!food) return item
  const { units: _units, ml: _ml, start: _start, ...copy } = food
  return { ...copy, ...(item.amount && { amount: item.amount }) }
}
const newestFirst = (a: Logged, b: Logged) => (a.entry.d === b.entry.d ? (b.entry.at || 0) - (a.entry.at || 0) : a.entry.d < b.entry.d ? 1 : -1)
const named = (x: Logged) => !!(x.entry.ref || x.entry.name.trim())

/** Each food ever logged as it was used last, the latest first. */
export function lastUses(docs: FoodDocs): Map<string, SavedItem> {
  const out = new Map<string, SavedItem>()
  const kept = keptFoods(docs)
  for (const { entry } of all(docs).filter(named).sort(newestFirst)) {
    const item = todays(itemOf(entry), kept)
    if (!out.has(keyOf(item))) out.set(keyOf(item), item)
  }
  return out
}

const LOOK_BACK_DAYS = 90
/** Foods of the last 90 days with the amount used last: what this meal usually is first, then the latest. */
export function eatAgain(docs: FoodDocs, meal: MealId, today: string, limit = 25): SavedItem[] {
  const from = shiftDay(today, 1 - LOOK_BACK_DAYS)
  const foods = new Map<string, { item: SavedItem; here: number }>()
  const kept = keptFoods(docs)
  for (const { entry } of all(docs).filter(x => named(x) && x.entry.d >= from && x.entry.d <= today).sort(newestFirst)) {
    const item = todays(itemOf(entry), kept)
    const key = keyOf(item)
    const food = foods.get(key) ?? { item, here: 0 }
    if (entry.meal === meal) food.here++
    foods.set(key, food)
  }
  // The sort keeps the latest first among foods this meal has had equally often.
  return [...foods.values()].sort((a, b) => b.here - a.here).slice(0, limit).map(x => x.item)
}

/** The ten foods logged that carry the most protein, among those where it is a quarter of the calories or more. */
export const proteinFoods = (docs: FoodDocs): SavedItem[] => [...lastUses(docs).values()]
  .flatMap(item => {
    const { protein, kcal } = item.ref && item.amount ? scaled(item) : { protein: null, kcal: null }
    return protein && protein >= 8 && protein * 4 >= (kcal ?? 0) * 0.25 ? [{ item, protein }] : []
  })
  .sort((a, b) => b.protein - a.protein).slice(0, 10).map(x => x.item)

export const savedMeals = (docs: FoodDocs): Saved[] => {
  const kept = keptFoods(docs)
  return Object.entries(docs[MAIN]?.items ?? {})
    .flatMap(([id, x]) => { const m = x as SavedMeal; return !isGone(x) && m.kind === 'meal' && typeof m.name === 'string' && Array.isArray(m.items) ? [{ id, meal: { ...m, items: m.items.map(x => todays(x, kept)) } }] : [] })
    .sort((a, b) => a.meal.name.localeCompare(b.meal.name))
}

export const itemsOf = (list: Logged[]): SavedItem[] => list.map(x => itemOf(x.entry))

/** A food's name: French where the app is and the food has one. */
export const nameIn = (f: Pick<FoodCopy, 'name' | 'nameFr'>, lang: string) => (lang === 'fr' && f.nameFr) || f.name

const mL = (s: string) => s.replace(/\bml\b/gi, 'mL')
/** "175 g", "1 medium", "500 mL" (two of 250 mL), "2 × 1 slice". `n` writes a number. */
export function amountText({ q, unit }: Amount, lang: string, n: (x: number) => string): string {
  if (!unit) return `${n(q)} g`
  const label = (lang === 'fr' && unit.fr) || unit.en
  const volume = /^(\d+) ml\b(.*)$/i.exec(label)
  if (volume) return `${n(q * Number(volume[1]))} mL${mL(volume[2]!)}`
  return !/^\d/.test(label) ? `${n(q)} ${mL(label)}` : q === 1 ? mL(label) : `${n(q)} × ${mL(label)}`
}
/** What a measure is called on its button. */
export const unitText = (unit: Amount['unit'], lang: string) => (unit ? mL((lang === 'fr' && unit.fr) || unit.en) : 'g')
