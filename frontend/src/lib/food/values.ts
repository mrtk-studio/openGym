import { parseValue } from '../typed-number.js'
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

export { parseValue }
/** An amount: more than nothing. */
export const parseAmount = (text: string) => parseValue(text) || null
