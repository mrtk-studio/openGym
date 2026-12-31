// The weekly review: what it reads from food, weight and training, and which one thing it suggests.
import { describe, expect, it } from 'vitest'
import { liftState, soFar, weekReview } from './coach-week.ts'
import type { CoachState } from './coach-week.ts'
import { shiftDay } from './food/diary.ts'
import type { FoodDocs, Item } from './food/types.ts'

// A Thursday: the last full week is Monday the 21st to Sunday the 27th.
const TODAY = '2026-12-31', FROM = '2026-12-21', TO = '2026-12-27'
const BENCH = '0025', ROW = '0027', SQUAT = '0043'
type Over = { kcal?: number; protein?: number | null; perWeek?: number; days?: number; items?: Record<string, unknown>; lifts?: Record<string, number[]>; S?: Partial<CoachState> & Record<string, unknown> }

/** Eight weeks of life up to yesterday. `lifts` are the weights lifted in the last sessions, all for 3 x 5; the heaviest so far was the plan. */
function life({ kcal = 2200, protein = 160, perWeek = -0.3, days = 56, items = {}, lifts = {}, S = {} }: Over = {}) {
  const docs: FoodDocs = { main: { items: {
    setup: { kind: 'setup', heightCm: 180, activity: 'sitting', trainingDays: 3, t: 1 },
    'target:2026-10-01': { kind: 'target', d: '2026-10-01', kcal: 2200, protein: 160, carbs: 220, fat: 75, t: 1 }, ...items,
  } as unknown as Record<string, Item> } }
  const bodyweight = []
  for (let i = 56; i >= 1; i--) {
    const d = shiftDay(TODAY, -i)
    if (i <= days) (docs[d.slice(0, 7)] ??= { items: {} }).items['e' + i] = { src: 'quick', name: '', v: { kcal, protein, carbs: 200, fat: 70, fibre: null, sugar: null, satFat: null, sodium: null }, d, meal: 'lunch', at: 1, t: 1 } as Item
    bodyweight.push({ d, w: Math.round((85 - perWeek * i / 7) * 100) / 100 })
  }
  // Monday, Wednesday and Friday, the last one on Friday the 25th.
  const dates = Array.from({ length: 20 }, (_, i) => shiftDay('2026-12-25', -Math.floor(i / 3) * 7 - [0, 2, 4][i % 3]!)).reverse()
  const workouts = dates.map(d => ({ d, id: d, routineId: 'r', name: 'Full', entries: [] as NonNullable<CoachState['workouts'][number]['entries']> }))
  for (const [id, w] of Object.entries(lifts)) w.forEach((kg, i) => {
    const aim = Math.max(...w.slice(0, i + 1))
    workouts[workouts.length - w.length + i]!.entries.push({ id, target: { weight: aim, sets: 3, reps: 5 }, sets: [1, 2, 3].map(() => ({ w: kg, r: 5, done: true })) } as never)
  })
  const state = {
    sex: 'male', birthYear: 1990, unit: 'kg', bodyweight, week: { 1: 'r', 3: 'r', 5: 'r' }, targetW: null, weekStart: 1,
    rateGoal: { dir: 'lose', by: 'w', lo: 0.2, hi: 0.4 },
    routines: [{ id: 'r', name: 'Full', ex: Object.keys(lifts).map(id => ({ id, sets: 3, reps: 5, weight: 60 })) }], workouts, dayPlan: {}, ...S,
  } as unknown as CoachState
  return [docs, state, TODAY] as const
}
const review = (over?: Over) => weekReview(...life(over))
const UP = [80, 82.5, 85, 87.5, 90], STUCK = [77.5, 80, 80, 80, 80], DOWN = [100, 100, 100, 100, 90, 90]

describe('the last full week', () => {
  it('is read side by side: food, weight and training', () => {
    const r = review({ lifts: { [BENCH]: UP } })
    expect(r).toMatchObject({ from: FROM, to: TO, weighIns: 21, empty: false, food: { days: 7, kcal: 2200, protein: 160 }, training: { done: 3, of: 3 } })
    expect(r.weight).toMatchObject({ status: 'in', dir: 'lose' })
    expect(r.weight!.perWeek).toBeCloseTo(-0.3, 1)
    expect(r.training.lifts).toEqual([{ id: BENCH, state: 'up', since: 0 }])
  })
  it('changes nothing when all is on track', () => { expect(review({ lifts: { [BENCH]: UP } })).toMatchObject({ tip: null, good: true }) })
  it('does not call it on track with a workout missed', () => {
    const [docs, S] = life({ lifts: { [BENCH]: UP } })
    expect(weekReview(docs, { ...S, workouts: S.workouts.filter(w => w.d !== '2026-12-23') }, TODAY)).toMatchObject({ tip: null, good: false, training: { done: 2, of: 3 } })
  })
  it('follows the week start of the profile', () => { expect(review({ S: { weekStart: 0 } })).toMatchObject({ from: '2026-12-20', to: '2026-12-26' }) })
  it('leaves numbers out with too few full days or weigh-ins', () => {
    const r = review({ days: 6, S: { bodyweight: [{ d: '2026-12-26', w: 85 }] } })
    expect(r).toMatchObject({ weight: null, weighIns: 1, tip: null, good: false, food: { days: 3, kcal: null, protein: null } })
  })
  it('knows a week with nothing in it, and what this week has so far', () => {
    const [docs, S] = life({ days: 3, S: { workouts: [], bodyweight: [{ d: '2026-12-30', w: 85 }] } })
    expect(weekReview(docs, S, TODAY)).toMatchObject({ empty: true, first: true })
    expect(weekReview(docs, { ...S, workouts: [{ d: '2026-11-02' }] }, TODAY)).toMatchObject({ empty: true, first: false })
    expect(soFar(docs, S, TODAY)).toMatchObject({ next: '2027-01-04', weighIns: 1, food: { days: 3 }, training: { done: 0 } })
  })
})

describe('the one suggestion', () => {
  it('is protein when it averages well under the target', () => {
    const { tip } = review({ protein: 118 })
    expect(tip).toEqual({ kind: 'protein', id: 'protein', dir: 'lose', under: 42 })
    expect(review({ protein: 140 }).tip).toBeNull()
    expect(review({ protein: null }).tip).toBeNull()
  })
  it('is food first when weight drops too fast and two lifts dropped', () => {
    const lifts = { [BENCH]: DOWN, [SQUAT]: DOWN }
    expect(review({ kcal: 1800, protein: 118, perWeek: -0.8, lifts }).tip).toMatchObject({ kind: 'closer', need: 'more', dropped: 2, kcal: 1800, target: 2200 })
    const { tip } = review({ protein: 118, perWeek: -0.8, lifts })
    expect(tip).toMatchObject({ kind: 'target', need: 'more', dropped: 2, from: 2200 })
    expect(tip?.kind === 'target' && tip.to.kcal > 2200).toBe(true)
  })
  it('is protein first when weight drops too fast but lifts hold', () => { expect(review({ kcal: 1800, protein: 118, perWeek: -0.8 }).tip?.kind).toBe('protein') })
  it('is more food when gaining does not happen, less when losing does not', () => {
    const gain = { rateGoal: { dir: 'gain', by: 'w', lo: 0.2, hi: 0.4 } }
    expect(review({ perWeek: 0, protein: 100, S: gain }).tip).toMatchObject({ kind: 'target', need: 'more', dir: 'gain' })
    expect(review({ perWeek: 0 }).tip).toMatchObject({ kind: 'target', need: 'less', dir: 'lose' })
    expect(review({ perWeek: 0, kcal: 2500 }).tip).toMatchObject({ kind: 'closer', need: 'less' })
  })
  it('is the lift when food and weight are fine', () => {
    expect(review({ lifts: { [BENCH]: UP, [SQUAT]: STUCK } }).tip).toEqual({ kind: 'lift', id: 'lift:' + SQUAT, ex: SQUAT, since: 3, routine: 'r', next: 'heavier', onTrack: true })
    expect(review({ days: 0, lifts: { [SQUAT]: STUCK } }).tip).toMatchObject({ kind: 'lift', onTrack: false })
  })
  it('goes along with what the plan has next for a stuck lift, until that alone did not help', () => {
    const next = (weights: number[], reps: number) => {
      const [docs, S] = life({ lifts: { [SQUAT]: weights } })
      for (const w of S.workouts) for (const e of w.entries as unknown as { sets: { r: number }[] }[]) for (const s of e.sets) s.r = reps
      const { tip } = weekReview(docs, S, TODAY)
      return tip?.kind === 'lift' ? tip.next : null
    }
    expect(next(STUCK, 4)).toBe('lighter')
    expect(next([...STUCK, 80, 80, 80], 4)).toBe('change')
  })
  it('is not about a lift that is in no routine', () => {
    const [docs, S] = life({ lifts: { [SQUAT]: STUCK } })
    expect(weekReview(docs, { ...S, routines: [] }, TODAY).tip).toBeNull()
  })
  it('waits after a target that just changed', () => {
    const kept = { 'checkin:2026-12-28': { kind: 'checkin', d: '2026-12-28', status: 'used', burn: 2500, kcal: 2200, t: 1 } }
    expect(review({ perWeek: 0, items: kept })).toMatchObject({ tip: null, wait: false, off: true })
    const lower = { 'target:2026-12-28': { kind: 'target', d: '2026-12-28', kcal: 2000, protein: 160, carbs: 200, fat: 60, t: 1 } }
    expect(review({ perWeek: 0, items: { ...kept, ...lower } })).toMatchObject({ tip: null, wait: true })
    // Not "your target is 2,200" when it no longer is.
    expect(review({ perWeek: 0, kcal: 2500, items: { ...kept, ...lower } }).tip).toBeNull()
  })
  it('never says to eat less at the goal weight or past it', () => {
    const at = { targetW: 86 }
    expect(review({ perWeek: 0, kcal: 2500, S: at })).toMatchObject({ tip: null, weight: { status: 'in', dir: 'hold' } })
    expect(review({ perWeek: -0.6, kcal: 1900, S: at }).tip).toMatchObject({ kind: 'closer', need: 'more', dir: 'hold' })
    expect(review({ perWeek: 0, kcal: 2500, S: { targetW: 80 } }).tip).toMatchObject({ need: 'less' })
  })
  it('leaves food and weight alone under 18, pregnant or breastfeeding', () => {
    expect(review({ protein: 90, perWeek: -0.8, S: { birthYear: 2010 } })).toMatchObject({ tip: null, good: false, weight: { status: null, dir: null } })
    const items = { setup: { kind: 'setup', heightCm: 180, activity: 'sitting', trainingDays: 3, expecting: true, t: 1 } }
    expect(review({ protein: 90, items }).tip).toBeNull()
  })
  it('leaves weight out with the body module off', () => {
    expect(review({ perWeek: -0.8, kcal: 1800, S: { modules: { body: false } } })).toMatchObject({ weight: null, tip: null })
  })
  it('leaves food out with the food module off', () => {
    expect(review({ protein: 90, S: { modules: { food: false } } })).toMatchObject({ tip: null, food: { days: 0, kcal: null, target: null } })
  })
})

describe('what was decided', () => {
  const done = (d: string, tip: string, status = 'skipped') => ({ ['review:' + d]: { kind: 'review', d, tip, status, t: 1 } })
  it('ends the suggestion for that week', () => { expect(review({ protein: 118, items: done(FROM, 'protein') })).toMatchObject({ tip: null, decided: 'skipped', good: false }) })
  it('rests for three weeks when skipped, and the next thing gets its turn', () => {
    const lifts = { [SQUAT]: STUCK }
    expect(review({ protein: 118, lifts, items: done('2026-11-30', 'protein') }).tip?.kind).toBe('lift')
    expect(review({ protein: 118, lifts, items: done('2026-11-23', 'protein') }).tip?.kind).toBe('protein')
    expect(review({ protein: 118, lifts, items: done('2026-12-14', 'protein', 'used') }).tip?.kind).toBe('protein')
  })
})

describe('a lift', () => {
  const state = (w: number[], targets?: number[]) => {
    const [, S] = life({ lifts: { [ROW]: w } })
    if (targets) S.workouts.filter(x => x.entries?.length).forEach((x, i) => { x.entries![0]!.target!.weight = targets[i] })
    return liftState(S, ROW, FROM, TO)?.state ?? null
  }
  it('goes up, stops, drops, or is too new to tell', () => {
    expect(state(UP)).toBe('up')
    expect(state(STUCK)).toBe('stuck')
    expect(state([80, 80, 80, 80])).toBe('stuck')
    expect(state([77.5, 80, 80])).toBeNull()
    expect(state(DOWN)).toBe('down')
    expect(state([80, 82.5, 82.5, 82.5])).toBe('up')
    expect(state([95, 100, 100, 100, 96, 98])).toBe('steady')
  })
  it('one bad day is not a drop', () => { expect(state([100, 100, 100, 100, 85])).not.toBe('down') })
  it('planned lighter is not a drop, and climbing back is not stuck', () => {
    expect(state([95, 97.5, 100, 100, 90, 90], [95, 97.5, 100, 100, 90, 90])).not.toBe('down')
    expect(state([95, 100, 100, 100, 92, 94, 96], [95, 100, 100, 100, 100, 100, 100])).not.toBe('stuck')
  })
  it('counts only when trained that week', () => {
    const [, S] = life({ lifts: { [ROW]: STUCK } })
    expect(liftState(S, ROW, '2026-12-28', TODAY)).toBeNull()
  })
})
