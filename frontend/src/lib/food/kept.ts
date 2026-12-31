// The foods that are this person's: typed from a nutrition label, or looked up by barcode and used.
// They live in `main` under their `ref`: `own:<barcode or id>`, `off:<barcode>`.
import { MAIN } from './doc.ts'
import { NUTRIENTS } from './types.ts'
import type { Amount, Food, FoodDocs, Unit } from './types.ts'

export interface Kept {
  foods: Food[]
  /** By the `ref` of an entry. What was typed from the label stands for what was looked up. */
  find(ref: string | undefined): Food | undefined
  byCode(code: string): Food | undefined
}

export const MILLILITRE: Unit = { en: 'ml', fr: 'ml', g: 1 }
/** One serving, where the food says what that is. A whole package is a measure, never a first guess. */
export const servingIn = (units: Unit[]) => units.find(u => u.en.startsWith('1 serving'))
export const startOf = (units: Unit[], liquid: boolean): Amount => { const unit = servingIn(units); return unit ? { q: 1, unit } : { q: 100, ...(liquid && { unit: MILLILITRE }) } }

/** The barcode of a food that has one. */
export const codeOf = (ref: string | undefined) => /^(?:own|off):(\d{8,14})$/.exec(ref ?? '')?.[1]

const isUnit = (u: unknown): u is Unit => !!u && typeof (u as Unit).en === 'string' && Number.isFinite((u as Unit).g) && (u as Unit).g > 0

/** A food from storage or from the server, or null when this version cannot read it. */
export function readFood(x: unknown, ref: string): Food | null {
  const f = x as Partial<Food> | null
  if (!f || typeof f !== 'object' || typeof f.name !== 'string' || !f.v || typeof f.v !== 'object') return null
  const values = f.v
  const units = Array.isArray(f.units) ? f.units.filter(isUnit) : []
  return {
    src: ref.startsWith('own:') ? 'own' : 'off', ref, name: f.name,
    ...(typeof f.nameFr === 'string' && { nameFr: f.nameFr }), ...(typeof f.brand === 'string' && { brand: f.brand }),
    v: Object.fromEntries(NUTRIENTS.map(n => [n, Number.isFinite(values[n]) ? values[n] : null])) as Food['v'],
    units, ...(f.ml && { ml: 1 }), start: startOf(units, !!f.ml),
  }
}

const known = new WeakMap<object, Kept>()
const NONE: Kept = { foods: [], find: () => undefined, byCode: () => undefined }

export function keptFoods(docs: FoodDocs): Kept {
  const doc = docs[MAIN]
  if (!doc) return NONE
  let kept = known.get(doc)
  if (kept) return kept
  const all = new Map<string, Food>()
  for (const [ref, x] of Object.entries(doc.items)) {
    if ((x as { kind?: unknown }).kind !== 'food' || !/^(?:own|off):./.test(ref)) continue
    const food = readFood(x, ref)
    if (food) all.set(ref, food)
  }
  const byCode = (code: string) => all.get('own:' + code) ?? all.get('off:' + code)
  const find = (ref: string | undefined) => { const code = codeOf(ref); return code ? byCode(code) : all.get(ref ?? '') }
  kept = { foods: [...all.values()].filter(f => find(f.ref) === f), find, byCode }
  known.set(doc, kept)
  return kept
}

/** Whether what is stored already says this, so it is not written and sent again. */
export function sameFood(stored: unknown, f: Omit<Food, 'start'>): boolean {
  if (!stored || (stored as { kind?: unknown }).kind !== 'food') return false
  const { start: _a, ...was } = readFood(stored, f.ref) ?? { start: null }
  const { start: _b, ...is } = readFood(f, f.ref)!
  return JSON.stringify(was) === JSON.stringify(is)
}
