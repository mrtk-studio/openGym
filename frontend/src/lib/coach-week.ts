// The weekly review on the Coach tab: food, weight and training of the last full week side by side,
// and one suggestion at most. Fixed rules, worked out on the device; no AI and nothing sent.
// Stored is only what was decided, `review:<first day>` in the food document `main`.
import { rateCorridor, rateStatus, weightRate } from './bodyweight.js'
import { EXIDX } from './exercises.js'
import { shiftDay } from './food/diary.ts'
import { isGone, MAIN } from './food/doc.ts'
import { answersOf, checkIn, fullDay, limited, targetOn } from './food/plan.ts'
import type { CheckIn, Profile, StoredReview, Target } from './food/plan.ts'
import type { FoodDocs } from './food/types.ts'
import { weekKey, weekStartOf } from './format.js'
import { entriesForExercise, entryExcluded } from './history.js'
import { isOn } from './modules.js'
import { bestSetOf } from './onerm.js'
import { buildPlannedEntry } from './session-start.js'
import { workoutsLeft } from './week-left.js'

interface Cfg { id: string }
interface Routine { id: string; ex?: Cfg[]; excludeFromProgression?: boolean }
interface Workout { d: string; entries?: { id: string; target?: { weight?: number } }[] }
export interface CoachState extends Profile { workouts: Workout[]; routines: Routine[]; weekStart?: number }

export interface Lift {
  id: string
  state: 'up' | 'down' | 'stuck' | 'steady'
  /** Sessions since the best one. */
  since: number
}
export type Need = 'more' | 'less'
export type Tip =
  | { kind: 'closer'; id: string; need: Need; dir: string; dropped: number; kcal: number; target: number }
  | { kind: 'target'; id: string; need: Need; dir: string; dropped: number; from: number; to: Target; burn: number }
  | { kind: 'protein'; id: string; dir: string | null; under: number }
  | { kind: 'lift'; id: string; ex: string; since: number; routine: string; next: 'lighter' | 'heavier' | 'change'; /** Food and weight are as planned. */ onTrack: boolean }

export interface Review {
  from: string; to: string
  /** Null with too few weigh-ins for a trend. */
  weight: { perWeek: number; status: string | null; dir: string | null } | null
  weighIns: number
  food: { days: number; kcal: number | null; protein: number | null; target: Target | null }
  training: { done: number; of: number | null; lifts: Lift[] }
  tip: Tip | null
  decided: StoredReview['status'] | null
  good: boolean
  /** The target changed in the last two weeks and the weight has yet to follow. */
  wait: boolean
  /** The weight is off its pace, and there is nothing to suggest for it yet. */
  off: boolean
  /** Nothing to review was logged that week; `first` when nothing was before it either. */
  empty: boolean
  first: boolean
}

export const FULL_DAYS = 4
const LOOK_BACK_DAYS = 56
const RESTS_DAYS = 21
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

/** A lift's best estimated one-rep max per session. Sessions planned lighter on purpose do not count. */
export function liftPoints(S: CoachState, id: string, since: string, to: string) {
  const points: { d: string; y: number }[] = []
  let planned = 0
  for (const w of S.workouts) {
    if (!w?.d || w.d < since || w.d > to) continue
    let y = 0, aim = 0
    for (const e of entriesForExercise(w, id) as NonNullable<Workout['entries']>) {
      if (entryExcluded(w, e)) continue
      const best = bestSetOf(e) as { est: number } | null
      if (best && best.est > y) { y = best.est; aim = Number(e.target?.weight) || 0 }
    }
    if (!y || (aim && aim < planned * 0.97)) continue
    if (aim) planned = aim
    points.push({ d: w.d, y })
  }
  return points
}

/** How a lift goes by its estimated one-rep max. */
export function liftState(S: CoachState, id: string, from: string, to: string): Lift | null {
  const points = liftPoints(S, id, shiftDay(to, -LOOK_BACK_DAYS), to)
  const last = points.at(-1)
  if (points.length < 4 || !last || last.d < from) return null
  let best = 0
  points.forEach((p, i) => { if (p.y > points[best]!.y * 1.005) best = i })
  const since = points.length - 1 - best
  const [a, b] = points.slice(-2).map(p => p.y) as [number, number]
  const usual = mean(points.slice(-5, -2).map(p => p.y))
  const state = a < usual * 0.95 && b < usual * 0.95 ? 'down'
    : best > 0 && points[best]!.d >= from ? 'up'
      : since >= 3 && b <= a * 1.005 ? 'stuck' : 'steady'
  return { id, state, since }
}

const stored = <T>(docs: FoodDocs, kind: string) =>
  Object.values(docs[MAIN]?.items ?? {}).filter(x => !isGone(x) && (x as { kind?: string }).kind === kind) as unknown as T[]

/** What the week needs to be reviewed, counted for the week `from` starts. */
function read(docs: FoodDocs, S: CoachState, from: string, to: string) {
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(from, i)).filter(d => d <= to)
  const full = !isOn(S, 'food') ? [] : days.flatMap(d => { const x = fullDay(docs, d, targetOn(docs, d)); return x ? [x] : [] })
  const protein = full.filter(x => !x.protein.atLeast).map(x => x.protein.value)
  const enough = full.length >= FULL_DAYS
  const plan = workoutsLeft(S, to)
  const logged = S.workouts.filter(w => w?.d >= from && w.d <= to)
  return {
    food: {
      days: full.length, target: isOn(S, 'food') ? targetOn(docs, to) : null,
      kcal: enough ? mean(full.map(x => x.kcal.value)) : null, protein: protein.length >= FULL_DAYS ? mean(protein) : null,
    },
    weighIns: S.bodyweight.filter(b => b.d > shiftDay(to, -21) && b.d <= to && b.w > 0).length,
    training: { done: plan ? plan.done : logged.length, of: plan ? plan.of : null },
    empty: !full.length && !logged.length && !S.bodyweight.some(b => b.d >= from && b.d <= to),
  }
}

/** What this week has so far, for before there is a first review. `next` is the day it comes. */
export function soFar(docs: FoodDocs, S: CoachState, today: string) {
  const from = weekKey(today, weekStartOf(S)) as string
  return { ...read(docs, S, from, today), next: shiftDay(from, 7) }
}

interface Rate { enough: boolean; perWeek?: number; mean?: number }
const HOLD = { dir: 'hold', by: '%', lo: 0, hi: 0.25 }
/** At the goal weight or past it, the way there is over: from then on it is about staying. */
function atGoal(S: CoachState, rate: Rate) {
  const dir = rateCorridor(S.rateGoal)?.dir, goal = Number(S.targetW)
  if (!rate.enough || !(goal > 0)) return false
  // Where the trend ends: its middle, and half of the three weeks on.
  const now = rate.mean! + rate.perWeek! * 1.5
  return dir === 'lose' ? now <= goal : dir === 'gain' && now >= goal
}

export function weekReview(docs: FoodDocs, S: CoachState, today: string): Review {
  const from = shiftDay(weekKey(today, weekStartOf(S)), -7), to = shiftDay(from, 6)
  const { food, weighIns, training, empty } = read(docs, S, from, to)
  const quiet = limited(answersOf(docs, S), Number(today.slice(0, 4)))

  const rate: Rate = weightRate(isOn(S, 'body') ? S.bodyweight : [], { now: new Date(to + 'T12:00:00').getTime() })
  const goal = quiet ? null : atGoal(S, rate) ? HOLD : S.rateGoal
  const dir = rateCorridor(goal)?.dir ?? null
  const status = rateStatus(rate, goal)
  const weight = rate.enough ? { perWeek: rate.perWeek!, status, dir } : null

  const planned = S.routines.filter(r => !r.excludeFromProgression).flatMap(r => (r.ex ?? []).map(cfg => ({ cfg, r })))
  const ids = [...new Set(S.workouts.filter(w => w?.d >= from && w.d <= to).flatMap(w => (w.entries ?? []).map(e => e?.id)))].filter(id => (EXIDX as Record<string, unknown>)[id])
  const lifts = ids.flatMap(id => liftState(S, id, from, to) ?? [])
  const dropped = lifts.filter(l => l.state === 'down').length

  const reviews = stored<StoredReview>(docs, 'review')
  const decided = reviews.find(x => x.d === from)?.status ?? null
  const rests = (id: string) => reviews.some(x => x.status === 'skipped' && x.tip === id && x.d < from && x.d >= shiftDay(from, -RESTS_DAYS))

  // Advice is about the target of today; one replaced since that week is no longer anyone's target.
  const aims = isOn(S, 'food') ? targetOn(docs, today) : null
  const kcalOff = food.kcal !== null && food.target ? food.kcal / food.target.kcal - 1 : null
  const calories = (): Tip | null => {
    if (!weight || !dir || !status || status === 'in' || food.kcal === null || !food.target || kcalOff === null) return null
    const need: Need = (dir === 'hold' ? weight.perWeek < 0 : (dir === 'lose') === (status === 'fast')) ? 'more' : 'less'
    const about = { id: 'food:' + need, need, dir, dropped }
    if (aims?.kcal === food.target.kcal && (need === 'more' ? kcalOff < -0.07 : kcalOff > 0.07)) return { kind: 'closer', ...about, kcal: food.kcal, target: food.target.kcal }
    // The one calorie calculation of the app: when it has nothing to suggest now, neither does this.
    const c: CheckIn | null = checkIn(docs, S, today)
    if (c?.kind !== 'ready' || c.steady || (need === 'more') !== (c.target.kcal > c.now)) return null
    return { kind: 'target', ...about, from: c.now, to: c.target, burn: c.burn }
  }
  const protein = (): Tip | null => {
    const aim = aims?.protein
    return !quiet && aim && food.protein !== null && food.protein < aim * 0.85 ? { kind: 'protein', id: 'protein', dir, under: aim - food.protein } : null
  }
  const onTrack = status === 'in' && kcalOff !== null && Math.abs(kcalOff) <= 0.1
  const lift = (): Tip | null => {
    for (const l of lifts.filter(l => l.state === 'stuck').sort((a, b) => b.since - a.since)) {
      const at = planned.find(x => x.cfg.id === l.id)
      if (!at || rests('lift:' + l.id)) continue
      // What the plan has for next time comes first; after six sessions that alone has not helped.
      const { kind } = buildPlannedEntry(S, at.cfg, at.r, {}).plan
      if (kind === 'deloadweek') continue
      const next = l.since >= 6 ? 'change' : kind === 'deload' ? 'lighter' : kind === 'up' ? 'heavier' : 'change'
      return { kind: 'lift', id: 'lift:' + l.id, ex: l.id, since: l.since, routine: at.r.id, next, onTrack }
    }
    return null
  }

  const food1 = calories()
  const urgent = food1?.id === 'food:more' && (dir === 'gain' || dropped >= 2)
  const tip = decided ? null : [urgent ? food1 : null, protein(), food1].find(x => x && !rests(x.id)) ?? lift()
  const good = !tip && !decided && onTrack && !!training.of && training.done >= training.of && !lifts.some(l => l.state === 'down' || l.state === 'stuck')
  const off = !tip && !decided && !!status && status !== 'in'
  const wait = off && !!aims && aims.kcal !== targetOn(docs, shiftDay(today, -14))?.kcal
  const first = empty && !S.workouts.some(w => w?.d < from) && !S.bodyweight.some(b => b.d < from) && !Object.values(docs).some(x => Object.values(x?.items ?? {}).some(e => !isGone(e) && 'meal' in e && (e as { d: string }).d < from))
  return { from, to, weight, weighIns, food, training: { ...training, lifts }, tip, decided, good, wait, off, empty, first }
}
