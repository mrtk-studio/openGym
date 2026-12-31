// The starting target from a few answers. From openNutrition (src/lib/targets.ts and the pace rules
// of src/modules/checkin/service.ts, commit 35d65c8, AGPL-3.0; NOTICE.md): resting energy by
// Mifflin-St Jeor, times everyday movement and training, shifted by a weekly pace. An estimate to
// start from; the weekly check-in (check-in.ts) replaces it with what really happens.
// Different here: the pace is the app's own weekly range, "average" has a minimum of its own, and
// nothing is rounded below the minimum.
import { KCAL_PER_KG } from './expenditure.ts'

export type Sex = 'male' | 'female' | 'average'
export type Activity = 'sitting' | 'mixed' | 'feet'
export type Goal = 'lose' | 'hold' | 'gain'

export interface About { sex: Sex; birthYear: number; heightCm: number; weightKg: number; activity: Activity; trainingDays: number }

/** Never suggest less than this, kcal a day. */
export const floorOf = (sex: Sex) => ({ male: 1500, female: 1200, average: 1350 })[sex]

/** Most to lose and to gain, in % of body weight a week. */
export const MOST = { lose: 0.75, gain: 0.25 }

export const ACTIVITY: Record<Activity, number> = { sitting: 1.2, mixed: 1.35, feet: 1.5 }
const TRAINING_DAY = 0.04
const FAT_PER_KG = 0.8
const proteinPerKg = (goal: Goal, trainingDays: number) => (goal !== 'hold' ? 2 : trainingDays >= 3 ? 1.8 : 1.6)

export interface Pace {
  /** Signed: losing is negative. */
  kgPerWeek: number
  /** The wanted pace was more than MOST. */
  limited: boolean
  /** Close to the goal weight, so it slows down. */
  easing: boolean
  /** At the goal weight or past it: now it is about holding. */
  reached: boolean
}

/** The pace to calculate with. Over the last four weeks before the goal it fades to a quarter. */
export function pace(wanted: number, weightKg: number, goalKg: number | null): Pace {
  if (!wanted) return { kgPerWeek: 0, limited: false, easing: false, reached: false }
  const left = goalKg === null ? Infinity : wanted < 0 ? weightKg - goalKg : goalKg - weightKg
  if (left <= 0) return { kgPerWeek: 0, limited: false, easing: false, reached: true }
  const most = (wanted < 0 ? MOST.lose : MOST.gain) * weightKg / 100
  const size = Math.min(Math.abs(wanted), most)
  const stretch = Math.max(1, 4 * size)
  const share = left >= stretch ? 1 : Math.max(0.25, left / stretch)
  return { kgPerWeek: Math.sign(wanted) * Math.round(size * share * 1000) / 1000, limited: Math.abs(wanted) > most + 0.005, easing: share < 1, reached: false }
}

export interface Suggestion {
  resting: number
  /** With everyday activity and training. */
  burn: number
  /** What the pace asks for, kcal a day. */
  change: number
  /** The minimum lifted the target. */
  floored: boolean
  kcal: number
  protein: number
  carbs: number
  fat: number
}

const round = (v: number, step: number) => Math.round(v / step) * step

export function suggest(p: About, goal: Goal, kgPerWeek: number, year: number): Suggestion {
  const sexTerm = p.sex === 'male' ? 5 : p.sex === 'female' ? -161 : -78
  const resting = 10 * p.weightKg + 6.25 * p.heightCm - 5 * Math.min(100, year - p.birthYear) + sexTerm
  const burn = resting * Math.min(2, ACTIVITY[p.activity] + TRAINING_DAY * p.trainingDays)
  const change = (kgPerWeek * KCAL_PER_KG) / 7
  const floor = Math.ceil(Math.max(resting, floorOf(p.sex)) / 10) * 10
  const kcal = Math.max(round(burn + change, 10), floor)
  const protein = round(proteinPerKg(goal, p.trainingDays) * p.weightKg, 5)
  const fat = round(Math.min((kcal * 0.35) / 9, Math.max((kcal * 0.2) / 9, FAT_PER_KG * p.weightKg)), 5)
  return {
    resting: Math.round(resting), burn: Math.round(burn), change: Math.round(change), floored: burn + change < floor - 10,
    kcal, protein, fat, carbs: round(Math.max(0, (kcal - protein * 4 - fat * 9) / 4), 5),
  }
}
