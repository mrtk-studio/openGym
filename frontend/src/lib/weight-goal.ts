// The way to a goal weight (S.targetW): steps at round numbers, which of them are reached, when
// the rest are due, and the goals reached before.
//
// Steps are worked out from the weigh-ins every time, so a corrected weigh-in or a second phone
// cannot leave a wrong tick. Stored are only
//   S.weightStart   { d, w } where the current goal started; with { held: true, goal } while that
//                   goal is being held
//   S.weightGoals   finished goals, { [id]: { d, w, goal, end, _ts } }, merged per goal like the
//                   other stamped maps (lib/sync-merge.js); { _ts } alone is one taken back
import { rateCorridor, weightRate } from './bodyweight.js'
import { shiftDay } from './food/diary.ts'
import { rangeAround } from './food/plan.ts'

interface WeighIn { d: string; w: number }
export interface PastGoal { d: string; w: number; goal: number; /** null when the day is not known */ end: string | null }
export interface WeightState {
  unit: string
  bodyweight: WeighIn[]
  targetW?: number | null
  rateGoal?: { dir: string; by: string; lo: number; hi: number } | null
  weightStart?: { d: string; w: number; held?: boolean; goal?: number } | null
  weightGoals?: Record<string, (Partial<PastGoal> & { _ts: number }) | null>
}

export interface Step {
  w: number
  reached: boolean
  /** The day it was reached; null when it was behind the first weigh-ins already. */
  on: string | null
  /** The day the trend gets there, when it does within a year. */
  around: string | null
}
export type Progress =
  /** Where it started has to be asked. */
  | { kind: 'start' }
  | { kind: 'holding'; goal: number }
  | {
    kind: 'going' | 'reached'
    start: number; goal: number; total: number
    /** The average now, and how much of `total` lies behind it. Null with too few recent weigh-ins. */
    average: number | null; done: number | null
    steps: Step[]; next: Step | null; last: Step | null
  }

/** A single weigh-in moves with water and salt, so an average needs this many. */
export const MIN_WEIGH_INS = 3
const round1 = (x: number) => Math.round(x * 10) / 10
const positive = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0
const isDay = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
const goalOf = (S: WeightState) => (positive(S.targetW) ? S.targetW : null)
const stepSize = (unit: string) => (unit === 'lb' ? 5 : 2)

/** Round numbers from start to goal, then the goal. None within two fifths of a step of either end. */
export function stepsBetween(start: number, goal: number, unit: string): number[] {
  if (Math.abs(goal - start) < 0.05) return []
  const size = stepSize(unit), way = goal < start ? -1 : 1, clear = size * 0.4
  const out: number[] = []
  const first = way < 0 ? Math.floor(start / size) * size : Math.ceil(start / size) * size
  for (let w = first; (goal - w) * way >= clear; w += way * size) if ((w - start) * way >= clear) out.push(w)
  return [...out, goal]
}

/**
 * The average at each weigh-in: of the seven days up to it, or of the last three weigh-ins of the
 * four weeks up to it when those days hold fewer. No entry where even that is too little.
 */
export function averages(bodyweight: WeighIn[]): WeighIn[] {
  const log = (Array.isArray(bodyweight) ? bodyweight : []).filter(b => isDay(b?.d) && positive(b.w)).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0))
  return log.flatMap((b, i) => {
    const week = shiftDay(b.d, -6), month = shiftDay(b.d, -27)
    let sum = 0, n = 0
    for (let j = i; j >= 0; j--) {
      const x = log[j]!
      if (x.d < month || (x.d < week && n >= MIN_WEIGH_INS)) break
      sum += x.w; n++
    }
    return n < MIN_WEIGH_INS ? [] : [{ d: b.d, w: sum / n }]
  })
}

/** The weight now: the average, or the last weigh-in while there are too few. */
function weightNow(S: WeightState): number | null {
  const log = S.bodyweight.filter(b => positive(b?.w))
  const last = log.at(-1), average = averages(log).at(-1)
  return average && average.d === last?.d ? round1(average.w) : last?.w ?? null
}

const startOf = (S: WeightState) => {
  const s = S.weightStart
  return s && isDay(s.d) && positive(s.w) ? { d: s.d, w: s.w } : null
}

/** A held goal that another device changed since is a new one, from where it was held. */
const holding = (S: WeightState) => {
  const goal = goalOf(S), s = S.weightStart
  return goal !== null && !!s?.held && positive(s.goal) && Math.abs(s.goal - goal) < 0.15
}

export function progress(S: WeightState, today: string): Progress | null {
  const goal = goalOf(S)
  if (goal === null) return null
  if (holding(S)) return { kind: 'holding', goal }
  const start = startOf(S)
  if (!start || Math.abs(goal - start.w) < 0.05) return { kind: 'start' }

  const way = goal < start.w ? -1 : 1
  const since = averages(S.bodyweight).filter(a => a.d >= start.d && a.d <= today)
  const latest = since.at(-1), weighed = S.bodyweight.filter(b => positive(b?.w) && b.d <= today).at(-1)
  const average = latest && latest.d === weighed?.d && latest.d > shiftDay(today, -28) ? latest.w : null
  const rate = weightRate(S.bodyweight, { now: new Date(today + 'T12:00:00').getTime() })
  // Under a tenth of a percent a week is as good as steady.
  const speed = rate.enough && rate.perWeek! * way > 0 && Math.abs(rate.pct!) >= 0.1 ? Math.abs(rate.perWeek!) : null
  const steps = stepsBetween(start.w, goal, S.unit).map((w): Step => {
    const i = since.findIndex(a => (a.w - w) * way >= -0.05)
    if (i >= 0) return { w, reached: true, on: i ? since[i]!.d : null, around: null }
    const days = speed === null || average === null ? null : Math.ceil(Math.max(0.1, (w - average) * way) / speed * 7)
    return { w, reached: false, on: null, around: days !== null && days <= 365 ? shiftDay(today, days) : null }
  })
  const next = steps.find(s => !s.reached) ?? null
  const total = Math.abs(goal - start.w)
  return {
    kind: next ? 'going' : 'reached', start: start.w, goal, total, average, steps, next, last: steps.findLast(s => s.reached) ?? null,
    done: !next ? total : average === null ? null : Math.min(total, Math.max(0, (average - start.w) * way)),
  }
}

/**
 * For a goal from before this was kept: the average furthest from it, within a year and since the
 * weight was last at the goal.
 */
export function suggestedStart(S: WeightState, today: string): WeighIn | null {
  const goal = goalOf(S), now = weightNow(S)
  if (goal === null || now === null) return null
  const year = averages(S.bodyweight).filter(a => a.d >= shiftDay(today, -365) && a.d <= today)
  // Stretches above and below the goal, in turn.
  const stretches: WeighIn[][] = []
  for (const a of year) {
    const last = stretches.at(-1)
    if (last && a.w > goal === last[0]!.w > goal) last.push(a)
    else stretches.push([a])
  }
  const far = (xs: WeighIn[] | undefined) => xs?.reduce((b, a) => (Math.abs(a.w - goal) > Math.abs(b.w - goal) + 0.05 ? a : b))
  let best = far(stretches.at(-1))
  // Just past the goal: the way to it is the stretch before.
  if (best && Math.abs(best.w - goal) < stepSize(S.unit) && stretches.length > 1) best = far(stretches.at(-2))
  return best ? { d: best.d, w: round1(best.w) } : { d: S.bodyweight.at(-1)!.d, w: now }
}

/** Finished goals, the latest first. */
export const pastGoals = (S: WeightState): PastGoal[] => Object.values(S.weightGoals ?? {})
  .filter((g): g is PastGoal & { _ts: number } => !!g && isDay(g.d) && positive(g.w) && positive(g.goal))
  .map(({ d, w, goal, end }) => ({ d, w, goal, end: isDay(end) ? end : null }))
  .sort((a, b) => ((a.end ?? a.d) < (b.end ?? b.d) ? 1 : -1))

/** The weekly range a new goal needs when the one there says the opposite. Null when it can stay. */
export function contradicts(S: WeightState, goal: number): WeightState['rateGoal'] {
  const range = rateCorridor(S.rateGoal), now = weightNow(S)
  if (!range || now === null || (goal === goalOf(S) && !holding(S)) || Math.abs(goal - now) < 0.05) return null
  const dir = goal < now ? 'lose' : 'gain'
  if (range.dir === dir) return null
  return rangeAround(dir, S.unit === 'lb' ? (dir === 'lose' ? 0.5 : 0.25) : dir === 'lose' ? 0.25 : 0.1)
}

/** Puts a reached goal among the finished ones. S is a draft. */
function finish(S: WeightState, today: string): boolean {
  const p = progress(S, today), start = startOf(S)
  if (p?.kind !== 'reached' || !start) return false
  // The same on every device, so two of them do not keep it twice.
  S.weightGoals = { ...S.weightGoals, [`${start.d}:${p.goal}`]: { d: start.d, w: start.w, goal: p.goal, end: p.last?.on ?? null, _ts: Date.now() } }
  return true
}

/** Sets, moves or removes (null) the goal weight. S is a draft of the state. */
export function setGoalWeight(S: WeightState, goal: number | null, today: string): void {
  const before = goalOf(S)
  const held = holding(S)
  if (goal === before && !held) return
  const finished = finish(S, today), start = startOf(S), now = weightNow(S)
  const moved = before !== null && !held && !finished
  S.rateGoal = (goal !== null && contradicts(S, goal)) || S.rateGoal
  S.targetW = goal
  if (goal === null) S.weightStart = null
  // A goal from before has no start yet: it is asked for, not made up.
  else if (moved && !start) S.weightStart = null
  else if (moved && start && now !== null && (goal - start.w) * (before - start.w) > 0 && (goal - start.w) * (goal - now) > 0) S.weightStart = start
  else S.weightStart = now === null ? null : { d: today, w: now }
}

/** At the goal: stay there. */
export function hold(S: WeightState, today: string): void {
  if (!finish(S, today)) return
  S.weightStart = { d: today, w: weightNow(S) ?? S.targetW!, goal: S.targetW!, held: true }
  S.rateGoal = rangeAround('hold', 0)
}

/** Undo of a change that finished a goal: what is not in `was` is taken back, on every device. */
export function takeBackGoals(S: WeightState, was: WeightState['weightGoals']): void {
  S.weightGoals = Object.fromEntries(Object.entries(S.weightGoals ?? {}).map(([k, g]) => [k, was?.[k] ?? (g?.goal ? { _ts: Date.now() } : g)]))
}
