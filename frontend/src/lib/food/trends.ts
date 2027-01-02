// Weeks of eating beside weight and lifts, for Progress. Counting only: nothing is stored or
// suggested. A day counts when the check-in would call it a full day, and today never does.
import { RATE_WINDOW_DAYS, weightRate } from '../bodyweight.js'
import { liftState } from '../coach-week.ts'
import type { CoachState } from '../coach-week.ts'
import { EXIDX } from '../exercises.js'
import { isOn } from '../modules.js'
import { shiftDay } from './diary.ts'
import { fullDay, targetOn } from './plan.ts'
import type { FoodDocs } from './types.ts'
import type { Total } from './values.ts'

export type Weeks = 1 | 4 | 12
export interface Count { hit: number; of: number }
export interface Trends {
  from: string; to: string
  logged: number
  protein: Count
  calories: Count
  average: { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null }
  /** Every day of the range, oldest first. kcal is null when the day is not logged. */
  days: { d: string; kcal: number | null; target: number | null }[]
  /** Change a week in the profile's unit; null with too few weigh-ins or Body off. */
  weight: number | null
  weightDays: number
  /** Null when no lift has enough sessions. */
  lifts: { up: number; down: number } | null
}

/** Only days where the value is fully known: unknown is not zero. */
const mean = (totals: Total[]) => {
  const known = totals.filter(x => !x.atLeast)
  return known.length ? known.reduce((s, x) => s + x.value, 0) / known.length : null
}

export function foodTrends(docs: FoodDocs, S: CoachState, today: string, weeks: Weeks): Trends {
  const length = 7 * weeks
  const from = shiftDay(today, -length), to = shiftDay(today, -1)
  const read = Array.from({ length }, (_, i) => {
    const d = shiftDay(from, i), target = targetOn(docs, d)
    return { d, target, total: fullDay(docs, d, target) }
  })
  const protein = { hit: 0, of: 0 }, calories = { hit: 0, of: 0 }
  for (const { target, total } of read) {
    if (!total || !target) continue
    calories.of++
    if (total.kcal.value <= target.kcal * 1.05) calories.hit++
    if (target.protein === null) continue
    // With part of it unknown, what is known can show a hit but never a miss.
    const hit = total.protein.value >= target.protein * 0.95
    if (hit) protein.hit++
    if (hit || !total.protein.atLeast) protein.of++
  }
  const full = read.flatMap(x => x.total ?? [])

  const weightDays = Math.max(RATE_WINDOW_DAYS, length)
  const rate: { enough: boolean; perWeek?: number } = weightRate(isOn(S, 'body') ? S.bodyweight : [], { now: new Date(to + 'T12:00:00').getTime(), days: weightDays })

  const trained = S.workouts.filter(w => w?.d >= from && w.d <= to).flatMap(w => (w.entries ?? []).map(e => e?.id))
  const lifts = [...new Set(trained)].filter(id => (EXIDX as Record<string, unknown>)[id]).flatMap(id => liftState(S, id, from, to) ?? [])

  return {
    from, to, logged: full.length, protein, calories,
    average: { kcal: mean(full.map(x => x.kcal)), protein: mean(full.map(x => x.protein)), carbs: mean(full.map(x => x.carbs)), fat: mean(full.map(x => x.fat)) },
    days: read.map(x => ({ d: x.d, kcal: x.total?.kcal.value ?? null, target: x.target?.kcal ?? null })),
    weight: rate.enough ? rate.perWeek! : null, weightDays,
    lifts: lifts.length ? { up: lifts.filter(l => l.state === 'up').length, down: lifts.filter(l => l.state === 'down').length } : null,
  }
}
