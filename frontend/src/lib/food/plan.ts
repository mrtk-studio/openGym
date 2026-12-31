// The food plan: the target of a day, the answers behind it and the weekly check-in. All of it lives
// in `main`: `setup`, `target:<first day>`, `checkin:<day>`. What the app already had stays where it
// was: sex, year of birth, weigh-ins, goal weight and the weekly range are the profile's.
import { rateCorridor } from '../bodyweight.js'
import { LB_KG } from '../units.js'
import { dayOf, shiftDay } from './diary.ts'
import { isGone, MAIN } from './doc.ts'
import { consecutiveDays, estimateExpenditure, proposeTargets } from './expenditure.ts'
import type { Macros } from './expenditure.ts'
import { ACTIVITY, floorOf, pace, suggest } from './targets.ts'
import type { About, Activity, Goal, Sex } from './targets.ts'
import type { FoodDocs, Stamp } from './types.ts'
import { sum } from './values.ts'

/** What this reads of the profile document. */
export interface Profile {
  sex?: string | undefined
  birthYear?: number | undefined
  unit: string
  bodyweight: { d: string; w: number }[]
  week?: Record<string, string | string[]>
  workouts?: { d?: string }[]
  /** Goal weight, in `unit`. */
  targetW?: number | null
  rateGoal?: { dir: string; by: string; lo: number; hi: number } | null
}

export interface Target extends Macros { kcal: number }
export interface StoredTarget extends Stamp, Macros { kind: 'target'; d: string; /** null: no target from this day on. */ kcal: number | null }
export interface Setup extends Stamp {
  kind: 'setup'
  /** Calculate with the average of both; otherwise the profile's sex counts. */
  average?: boolean
  heightCm?: number | null
  /** These two only once every question was answered. */
  activity?: Activity
  trainingDays?: number
  /** Pregnant or breastfeeding. */
  expecting?: boolean
  paused?: boolean
}
export interface StoredCheckIn extends Stamp { kind: 'checkin'; d: string; status: 'used' | 'edited' | 'skipped'; burn: number; kcal: number | null }

/** The Coach tab's weekly review (lib/coach-week.ts) of the week that began on `d`. */
export interface StoredReview extends Stamp { kind: 'review'; d: string; tip: string; status: 'used' | 'skipped' }

export const targetId = (d: string) => 'target:' + d
export const checkInId = (d: string) => 'checkin:' + d
export const reviewId = (from: string) => 'review:' + from
export const SETUP = 'setup'

export const kept = (docs: FoodDocs, id: string) => {
  const x = docs[MAIN]?.items[id]
  return x && !isGone(x) ? x : undefined
}
const ofKind = <T extends { kind: string; d: string }>(docs: FoodDocs, kind: T['kind']): T[] =>
  (Object.values(docs[MAIN]?.items ?? {}) as unknown as T[]).filter(x => x.kind === kind && typeof x.d === 'string').sort((a, b) => (a.d < b.d ? -1 : 1))

const known = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null)

/** The targets of every day: each holds from its day until the next. */
function targets(docs: FoodDocs) {
  const list = ofKind<StoredTarget>(docs, 'target').filter(x => x.kcal === null || known(x.kcal) !== null)
  return (day: string): Target | null => {
    const x = list.findLast(x => x.d <= day)
    return x && x.kcal !== null ? { kcal: x.kcal, protein: known(x.protein), carbs: known(x.carbs), fat: known(x.fat) } : null
  }
}
export const targetOn = (docs: FoodDocs, day: string) => targets(docs)(day)

const kgIn = (unit: string) => (unit === 'lb' ? LB_KG : 1)
const last = <T>(list: T[] | undefined) => (Array.isArray(list) ? list.at(-1) : undefined)
function setupItem(docs: FoodDocs): Setup | undefined {
  const x = kept(docs, SETUP) as Setup | undefined
  if (x?.kind !== 'setup') return undefined
  // An activity of a newer version is nothing to calculate with here.
  const { activity, ...rest } = x
  return activity && Object.hasOwn(ACTIVITY, activity) ? x : rest
}
const sexOf = (s: Setup | undefined, S: Profile): Sex | null => (s?.average ? 'average' : S.sex === 'male' || S.sex === 'female' ? S.sex : null)
const goalWeightOf = (S: Profile) => (Number(S.targetW) > 0 ? Number(S.targetW) : null)

/** The questions as they stand. Weights in the profile's unit; null is not answered. */
export interface Answers {
  sex: Sex | null
  birthYear: number | null
  heightCm: number | null
  weight: number | null
  activity: Activity
  trainingDays: number
  expecting: boolean
  goal: Goal
  goalWeight: number | null
}

export function answersOf(docs: FoodDocs, S: Profile): Answers {
  const s = setupItem(docs)
  const planned = Object.values(S.week ?? {}).filter(x => (Array.isArray(x) ? x.length : x)).length
  const range = rateCorridor(S.rateGoal)
  const weight = last(S.bodyweight)?.w ?? null, goalWeight = goalWeightOf(S)
  // Without a weekly range, a goal weight says which way it goes.
  const way = weight === null || goalWeight === null || weight === goalWeight ? 'hold' : goalWeight < weight ? 'lose' : 'gain'
  return {
    sex: sexOf(s, S), birthYear: known(S.birthYear), heightCm: known(s?.heightCm), weight,
    activity: s?.activity ?? 'sitting', trainingDays: s?.trainingDays ?? planned, expecting: !!s?.expecting,
    goal: (range?.dir as Goal | undefined) ?? way, goalWeight,
  }
}

/** The answers a suggestion needs, or null until every question was answered. */
export function setupOf(docs: FoodDocs, S: Profile): (Omit<About, 'weightKg'> & { expecting: boolean; paused: boolean }) | null {
  const s = setupItem(docs)
  const sex = sexOf(s, S), birthYear = known(S.birthYear), heightCm = known(s?.heightCm)
  if (!s?.activity || !sex || birthYear === null || heightCm === null) return null
  return { sex, birthYear, heightCm, activity: s.activity, trainingDays: known(s.trainingDays) ?? 0, expecting: !!s.expecting, paused: !!s.paused }
}

/** Only the year of birth is known, so who could still be 17 counts as under 18. */
export const limited = (a: { birthYear: number | null; expecting: boolean }, year: number) =>
  a.expecting || (a.birthYear !== null && year - a.birthYear <= 18)

/** On which side of today's weight a goal weight lies that contradicts the goal. */
export function problem(goal: Goal, weight: number, goalWeight: number | null): 'above' | 'below' | null {
  if (goalWeight === null || goal === 'hold') return null
  return goal === 'lose' ? (goalWeight > weight ? 'above' : null) : goalWeight < weight ? 'below' : null
}

/** The middle of the weekly range, kg a week, losing negative. Null without a range. */
export function paceOf(range: Profile['rateGoal'], weightKg: number, unit: string): number | null {
  const c = rateCorridor(range)
  if (!c) return null
  const middle = (c.min + c.max) / 2
  return middle * (c.by === '%' ? weightKg / 100 : kgIn(unit))
}

/** The app's weekly range for a pace picked here, a fifth to either side. `size` in the profile's unit. */
export function rangeAround(goal: Goal, size: number) {
  const r = (x: number) => Math.round(x * 100) / 100
  return goal === 'hold' ? { dir: 'hold', by: '%', lo: 0, hi: 0.25 } : { dir: goal, by: 'w', lo: r(size * 0.8), hi: r(size * 1.2) }
}

export const kgOf = (w: number, unit: string) => w * kgIn(unit)

export type CheckIn =
  | { kind: 'paused' }
  | { kind: 'waiting'; /** Still needed. */ days: number; weighIns: number; /** Weigh-ins are too close together. */ spread: boolean }
  | {
    kind: 'ready'
    /** kcal eaten a day and the weight's change a week (in the profile's unit), over the last three weeks. */
    intake: number; perWeek: number
    burn: number; burnWas: number
    now: number; target: Target; steady: boolean; reached: boolean
  }

const LOOK_BACK_DAYS = 120
const WINDOW_DAYS = 21
const NEEDED = { days: 7, weighIns: 3, span: 10 }

/** The totals of a day that looks fully logged, else null: a day half logged is not a day of eating little. */
export function fullDay(docs: FoodDocs, d: string, target: Target | null) {
  const eaten = dayOf(docs, d), total = sum(eaten.map(x => x.entry))
  return eaten.length && !total.kcal.atLeast && total.kcal.value >= Math.max(800, 0.4 * (target?.kcal ?? 0)) ? total : null
}

/** The check-in to show today, or null when there is none. Nothing changes until the person says so. */
export function checkIn(docs: FoodDocs, S: Profile, today: string): CheckIn | null {
  const on = targets(docs)
  const now = on(today)
  const setup = setupOf(docs, S)
  if (!now || !setup || !rateCorridor(S.rateGoal) || limited(setup, Number(today.slice(0, 4)))) return null
  if (setup.paused) return { kind: 'paused' }
  const before = ofKind<StoredCheckIn>(docs, 'checkin').findLast(x => x.d <= today)
  if (before && before.d > shiftDay(today, -7)) return null

  // Today is not over, so it never counts.
  const to = shiftDay(today, -1), from = shiftDay(today, -LOOK_BACK_DAYS)
  const kg = kgIn(S.unit)
  const by = new Map<string, { intake?: number; weightKg?: number }>()
  for (let d = from; d <= to; d = shiftDay(d, 1)) {
    const eaten = fullDay(docs, d, on(d))
    if (eaten) by.set(d, { intake: eaten.kcal.value })
  }
  for (const b of S.bodyweight) if (b.d >= from && b.d <= to && b.w > 0) by.set(b.d, { ...by.get(b.d), weightKg: b.w * kg })
  const days = consecutiveDays(from, to, by)
  const recent = days.slice(-WINDOW_DAYS)

  const first = days.find(d => d.weightKg !== undefined)?.weightKg
  const guess = first === undefined ? 0 : suggest({ ...setup, weightKg: first }, 'hold', 0, Number(today.slice(0, 4))).burn
  const est = estimateExpenditure(days, guess)
  const trendKg = est.points.at(-1)?.trendKg ?? null
  const fresh = est.points.slice(-7).some(p => p.updated)
  if (!est.basis || !fresh || est.confidence < 0.25 || trendKg === null) {
    const weighed = recent.flatMap((d, i) => (d.weightKg === undefined ? [] : [i]))
    // Today's counts from tomorrow, but nobody has to be asked for it again.
    if (S.bodyweight.some(b => b.d === today && b.w > 0)) weighed.push(recent.length)
    const need = (n: number, have: number) => Math.max(0, n - have)
    const weighIns = need(NEEDED.weighIns, weighed.length)
    return { kind: 'waiting', days: need(NEEDED.days, recent.filter(d => d.intake !== undefined).length), weighIns, spread: !weighIns && weighed.at(-1)! - weighed[0]! < NEEDED.span }
  }
  const p = pace(paceOf(S.rateGoal, trendKg, S.unit)!, trendKg, S.targetW ? S.targetW * kg : null)
  const { raw: _raw, steady, ...target } = proposeTargets({ tdee: est.tdee, kgPerWeek: p.kgPerWeek, current: now, floor: floorOf(setup.sex) })
  return {
    kind: 'ready', intake: Math.round(est.basis.meanIntake / 10) * 10, perWeek: est.basis.kgPerWeek / kg,
    burn: est.tdee, burnWas: known(before?.burn) ?? guess, now: now.kcal, target, steady, reached: p.reached,
  }
}
