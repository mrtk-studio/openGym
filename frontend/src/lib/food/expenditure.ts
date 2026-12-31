// From openNutrition (src/lib/expenditure.ts, commit 35d65c8, AGPL-3.0; NOTICE.md), changed to this
// diary's names and to targets that may leave a value open.
// Adaptive expenditure: how much energy someone really burns, worked out from what they eat and
// how their weight moves. Energy balance, no machine learning: expenditure = intake - stored change,
// with 7700 kcal per kg for gain and loss alike. The building blocks are public (Hacker's Diet trend
// weight, MacroFactor's published rules: a weekly update needs 4 logged days out of 7, unlogged days
// are not zero, moves are smoothed); the constants are our own and tested against simulated data.

export const KCAL_PER_KG = 7700
const ALPHA = 0.1 // trend weight smoothing per day
const WINDOW = 21 // days of intake and trend slope behind each estimate
const MIN_COMPLETE_IN_WEEK = 4
const MIN_COMPLETE_IN_WINDOW = 7

export interface ExpDay {
  date: string
  /** kcal eaten, only for days the person logged completely */
  intake?: number
  weightKg?: number
}

export interface ExpPoint {
  date: string
  /** smoothed body weight, null before the first weigh-in */
  trendKg: number | null
  /** estimated daily expenditure, kcal */
  tdee: number
  /** true when this day's data moved the estimate */
  updated: boolean
}

export interface ExpResult {
  points: ExpPoint[]
  /** the estimate today, rounded */
  tdee: number
  /** 0..1: how much of it comes from real data rather than the starting guess */
  confidence: number
  /** what went into the last update, for "why it changed" */
  basis: { days: number; completeDays: number; weighIns: number; meanIntake: number; kgPerWeek: number; /** what this window alone says, before smoothing */ observed: number } | null
}

const DAY = 86_400_000
const dayIndex = (iso: string) => Math.floor(Date.parse(iso + 'T12:00:00Z') / DAY)

/** OLS slope of points (x in days). */
function slope(pts: { x: number; y: number }[]): number {
  const n = pts.length
  if (n < 2) return 0
  const mx = pts.reduce((a, p) => a + p.x, 0) / n
  const my = pts.reduce((a, p) => a + p.y, 0) / n
  let num = 0
  let den = 0
  for (const p of pts) {
    num += (p.x - mx) * (p.y - my)
    den += (p.x - mx) ** 2
  }
  return den ? num / den : 0
}

/**
 * Trend weight: an exponentially smoothed average (10 % a day). A gap of n days counts as n steps,
 * and a single weigh-in more than 2.5 % off the trend (water, travel) is clamped.
 */
export function trendWeights(days: { date: string; weightKg?: number }[]): (number | null)[] {
  let t: number | null = null
  let last = 0
  return days.map((d, i) => {
    if (d.weightKg !== undefined) {
      if (t === null) t = d.weightKg
      else {
        const a = 1 - Math.pow(1 - ALPHA, Math.max(1, i - last))
        const dev = Math.max(-0.025 * t, Math.min(0.025 * t, d.weightKg - t))
        t += a * dev
      }
      last = i
    }
    return t
  })
}

/**
 * Runs day by day from `prior` (the starting guess, e.g. Mifflin-St Jeor times activity).
 * `days` must be consecutive dates, oldest first; missing data is simply absent.
 */
export function estimateExpenditure(days: ExpDay[], prior: number): ExpResult {
  const trend = trendWeights(days)
  let tdee = prior
  let evidence = 0
  let basis: ExpResult['basis'] = null
  const points: ExpPoint[] = days.map((d, i) => {
    const from = Math.max(0, i - WINDOW + 1)
    const win = days.slice(from, i + 1)
    const complete = win.filter((x) => x.intake !== undefined)
    const week = days.slice(Math.max(0, i - 6), i + 1).filter((x) => x.intake !== undefined).length
    // the slope comes from the weigh-ins themselves (the smoothed trend lags weeks behind a steady
    // change); each is clamped to 2.5 % around the trend so one odd morning cannot swing it
    const pts = win
      .map((x, j) => ({ x: j, w: x.weightKg, t: trend[from + j] ?? null }))
      .filter((p): p is { x: number; w: number; t: number } => p.w !== undefined && p.t !== null)
      .map((p) => ({ x: p.x, y: Math.max(p.t * 0.975, Math.min(p.t * 1.025, p.w)) }))
    const weighIns = pts.length
    const span = weighIns ? pts[weighIns - 1]!.x - pts[0]!.x : 0
    let updated = false
    if (week >= MIN_COMPLETE_IN_WEEK && complete.length >= MIN_COMPLETE_IN_WINDOW && weighIns >= 3 && span >= 10) {
      const meanIntake = complete.reduce((a, x) => a + x.intake!, 0) / complete.length
      const kgPerDay = slope(pts)
      const observed = meanIntake - kgPerDay * KCAL_PER_KG
      // trust grows with complete days; any single day moves the estimate by at most 1 %
      evidence = Math.min(1, evidence + 1 / 28)
      const k = 0.1 * Math.min(1, complete.length / 14)
      const step = Math.max(-0.01 * tdee, Math.min(0.01 * tdee, k * (observed - tdee)))
      tdee += step
      updated = true
      basis = { days: win.length, completeDays: complete.length, weighIns, meanIntake: Math.round(meanIntake), kgPerWeek: Math.round(kgPerDay * 7 * 1000) / 1000, observed: Math.round(observed) }
    }
    return { date: d.date, trendKg: trend[i] == null ? null : Math.round(trend[i]! * 100) / 100, tdee: Math.round(tdee), updated }
  })
  return { points, tdee: Math.round(tdee), confidence: Math.round(evidence * 100) / 100, basis }
}

/** Fills the dates between first and last so the estimate can walk day by day. */
export function consecutiveDays(from: string, to: string, by: Map<string, { intake?: number; weightKg?: number }>): ExpDay[] {
  const out: ExpDay[] = []
  for (let d = dayIndex(from); d <= dayIndex(to); d++) {
    const date = new Date(d * DAY).toISOString().slice(0, 10)
    out.push({ date, ...by.get(date) })
  }
  return out
}

const round = (v: number, step: number) => Math.round(v / step) * step

export interface Macros { protein: number | null; carbs: number | null; fat: number | null }

/** Protein stays, fat gives way when it no longer fits, carbs take the rest. What was left open stays open. */
export function splitAt(kcal: number, now: Macros): Macros {
  if (now.protein === null || now.fat === null) return now
  let { protein, fat } = now
  fat = round(Math.min(fat, (kcal * 0.35) / 9), 5)
  if (protein * 4 + fat * 9 > kcal) fat = Math.max(0, Math.floor((kcal - protein * 4) / 9 / 5) * 5)
  if (protein * 4 + fat * 9 > kcal) protein = Math.floor(kcal / 4 / 5) * 5
  return { protein, fat, carbs: now.carbs === null ? null : round(Math.max(0, (kcal - protein * 4 - fat * 9) / 4), 5) }
}

export interface Proposal extends Macros {
  kcal: number
  /** the target the maths asks for before smoothing */
  raw: number
  /** true when the change is too small to bother (within 50 kcal) */
  steady: boolean
}

/**
 * The new daily target: expenditure plus the energy for the weekly pace, moved halfway from the
 * current one (big jumps arrive over two or three check-ins), never below the floor.
 */
export function proposeTargets(c: { tdee: number; kgPerWeek: number; current: Macros & { kcal: number }; floor: number }): Proposal {
  const raw = Math.max(c.floor, c.tdee + (c.kgPerWeek * KCAL_PER_KG) / 7)
  const { kcal: cur, ...macros } = c.current
  const steady = Math.abs(raw - cur) < 50 && cur >= c.floor
  const kcal = steady ? cur : round(Math.max(c.floor, cur + 0.5 * (raw - cur)), 10)
  return { kcal, raw: Math.round(raw), steady, ...(steady ? macros : splitAt(kcal, macros)) }
}
