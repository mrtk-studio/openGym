import { NUTRIENTS } from './types.ts'
import type { Amount, FoodCopy, MealId, Nutrient, Values } from './types.ts'

/** Breakfast until 10:30, lunch until 15:00, dinner until 21:00, then snacks. */
export function mealAt(now: Date): MealId {
  const m = now.getHours() * 60 + now.getMinutes()
  return m < 630 ? 'breakfast' : m < 900 ? 'lunch' : m < 1260 ? 'dinner' : 'snacks'
}

export const grams = (a: Amount) => a.q * (a.unit?.g ?? 1)

type Eaten = Pick<FoodCopy, 'src' | 'v'> & { amount?: Amount }

/** What was eaten: per 100 g times the amount. A quick entry already is the whole thing. */
export function scaled({ v, amount }: Eaten): Values {
  if (!amount) return v
  const k = grams(amount) / 100
  return Object.fromEntries(NUTRIENTS.map(n => [n, v[n] === null || v[n] === undefined ? null : v[n] * k])) as Values
}

export interface Total { value: number; /** Something in it has no known value, so there is more. */ atLeast: boolean }

export function sum(eaten: Eaten[]): Record<Nutrient, Total> {
  const each = eaten.map(scaled)
  return Object.fromEntries(NUTRIENTS.map(n => [n, {
    value: each.reduce((s, v) => s + (v[n] ?? 0), 0),
    atLeast: each.some(v => v[n] === null || v[n] === undefined),
  }])) as Record<Nutrient, Total>
}

/** Thousands as the app shows them ("2,300") or as typed in French ("2 300"). */
const grouped = /^[1-9]\d{0,2}(?:,\d{3})+$|^[1-9]\d{0,2}(?:\s\d{3})+$/

/** A typed number of 0 or more, or null. A comma before anything but three digits is a decimal. */
export function parseValue(text: string): number | null {
  const s = text.trim()
  if (grouped.test(s)) return Number(s.replace(/[,\s]/g, ''))
  const part = /^(\d{1,3})\/(\d{1,3})$/.exec(s)
  if (part) return Number(part[2]) ? Number(part[1]) / Number(part[2]) : null
  if (!/^(\d+([.,]\d*)?|[.,]\d+)$/.test(s)) return null
  return Number(s.replace(',', '.'))
}
/** An amount: more than nothing. */
export const parseAmount = (text: string) => parseValue(text) || null
