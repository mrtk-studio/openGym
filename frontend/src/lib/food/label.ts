// A nutrition label as typed: values per serving, which the diary keeps per 100 g (or 100 mL).
import { servingIn, startOf } from './kept.ts'
import { NUTRIENTS } from './types.ts'
import type { Food, Nutrient, Unit, Values } from './types.ts'

export interface Label { name: string; brand: string; size: number; liquid: boolean; v: Values }

const sizeText = (g: number, liquid: boolean) => `${Math.round(g * 10) / 10} ${liquid ? 'mL' : 'g'}`
export const servingOf = (g: number, liquid: boolean): Unit =>
  ({ en: `1 serving (${sizeText(g, liquid)})`, fr: `1 portion (${sizeText(g, liquid).replace('.', ',')})`, g })

/** The values no serving of this size can hold: most often the size or a decimal point was mistyped. */
export function tooMuch(size: number, v: Values): Nutrient[] {
  const most: Partial<Record<Nutrient, number>> = { kcal: 9.5, sodium: 400 }
  // Labels round to the nearest gram, which matters in a small serving.
  return NUTRIENTS.filter(n => (v[n] ?? 0) > size * (most[n] ?? 1) + (n === 'kcal' ? 5 : n === 'sodium' ? 0 : 0.5))
}

const round = (x: number) => Math.round(x * 1000) / 1000

export function foodFromLabel({ name, brand, size, liquid, v }: Label, ref: string): Food {
  const units = [servingOf(size, liquid)]
  return {
    src: 'own', ref, name: name.trim(), ...(brand.trim() && { brand: brand.trim() }),
    v: Object.fromEntries(NUTRIENTS.map(n => { const x = v[n]; return [n, x === null ? null : round(x * 100 / size)] })) as Values,
    units, ...(liquid && { ml: 1 }), start: startOf(units, liquid),
  }
}

/** What the form starts with: a food to correct, or what a lookup knew of one. */
export function labelOf(food: Food | undefined): { name: string; brand: string; size: number | null; liquid: boolean; v: Values } {
  // Without a serving, what is known is known per 100.
  const size = food ? servingIn(food.units)?.g ?? 100 : null
  return {
    name: food?.name ?? '', brand: food?.brand ?? '', size, liquid: !!food?.ml,
    v: Object.fromEntries(NUTRIENTS.map(n => { const x = food?.v[n] ?? null; return [n, x === null || !size ? null : x * size / 100] })) as Values,
  }
}
