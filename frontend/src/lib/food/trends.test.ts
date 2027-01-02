// Weeks of eating beside weight and lifts, as Progress shows them.
import { describe, expect, it } from 'vitest'
import { shiftDay } from './diary.ts'
import { foodTrends } from './trends.ts'
import type { CoachState } from '../coach-week.ts'
import type { FoodDocs, Item } from './types.ts'

const TODAY = '2027-01-02', LAST = '2027-01-01'
const target = { kcal: 2000, protein: 160, carbs: 200, fat: 70 }
const values = (kcal: number, protein: number | null) => ({ kcal, protein, carbs: 200, fat: 70, fibre: null, sugar: null, satFat: null, sodium: null })

/** One quick entry per [day, kcal, protein], under a target from October. */
function diary(eaten: [string, number, number | null][], more: Record<string, unknown> = {}, aimed = true) {
  const main: Record<string, unknown> = aimed ? { 'target:2026-10-01': { kind: 'target', d: '2026-10-01', ...target, t: 1 }, ...more } : more
  const docs: FoodDocs = { main: { items: main as Record<string, Item> } }
  eaten.forEach(([d, kcal, protein], i) => {
    (docs[d.slice(0, 7)] ??= { items: {} }).items['e' + i] = { src: 'quick', name: '', v: values(kcal, protein), d, meal: 'lunch', at: i, t: 1 } as Item
  })
  return docs
}
const me = (over: Partial<CoachState> = {}): CoachState => ({ sex: 'male', birthYear: 1990, unit: 'kg', bodyweight: [], week: {}, workouts: [], routines: [], targetW: null, rateGoal: null, ...over })
const week = (docs: FoodDocs, S = me()) => foodTrends(docs, S, TODAY, 1)

describe('the range', () => {
  it('covers the days ending yesterday', () => {
    const r = week(diary([]))
    expect(r).toMatchObject({ from: '2026-12-26', to: LAST })
    expect(r.days).toHaveLength(7)
    expect(foodTrends(diary([]), me(), TODAY, 12).days).toHaveLength(84)
  })
  it('never counts today', () => { expect(week(diary([[TODAY, 2000, 160]])).logged).toBe(0) })
  it('leaves a half-logged day missing', () => {
    const r = week(diary([[LAST, 500, 40]]))
    expect(r.logged).toBe(0)
    expect(r.days.at(-1)).toEqual({ d: LAST, kcal: null, target: 2000 })
    expect(r.average.kcal).toBeNull()
  })
})

describe('the counts', () => {
  it('say there was a protein target even when no day can be judged', () => {
    const r = week(diary([[LAST, 2000, null]]))
    expect(r.protein).toEqual({ hit: 0, of: 0 })
    expect(r.proteinAimed).toBe(true)
    expect(week(diary([[LAST, 2000, 160]], {}, false)).proteinAimed).toBe(false)
  })
  it('judge protein at 95 % and calories at 105 %', () => {
    const r = week(diary([['2026-12-31', 2100, 152], [LAST, 2101, 151]]))
    expect(r.protein).toEqual({ hit: 1, of: 2 })
    expect(r.calories).toEqual({ hit: 1, of: 2 })
  })
  it('never read unknown protein as zero', () => {
    const r = week(diary([['2026-12-30', 1000, 160], ['2026-12-30', 1000, null], ['2026-12-31', 1000, 50], ['2026-12-31', 1000, null], [LAST, 2000, 100]]))
    expect(r.protein).toEqual({ hit: 1, of: 2 })
    expect(r.average.protein).toBe(100)
  })
  it('use the target each day had', () => {
    const later = { 'target:2026-12-30': { kind: 'target', d: '2026-12-30', ...target, kcal: 1800, t: 1 } }
    const r = week(diary([['2026-12-29', 2000, 160], ['2026-12-30', 2000, 160]], later))
    expect(r.calories).toEqual({ hit: 1, of: 2 })
    expect(r.days.map(x => x.target).slice(2, 5)).toEqual([2000, 2000, 1800])
  })
  it('without a target average the days and call nothing hit or missed', () => {
    const r = week(diary([[LAST, 2000, 160]], {}, false))
    expect(r.logged).toBe(1)
    expect(r.protein).toEqual({ hit: 0, of: 0 })
    expect(r.calories).toEqual({ hit: 0, of: 0 })
    expect(r.average).toEqual({ kcal: 2000, protein: 160, carbs: 200, fat: 70 })
  })
})

describe('weight and lifts', () => {
  const weighed = () => Array.from({ length: 28 }, (_, i) => ({ d: shiftDay(TODAY, i - 28), w: 85 - 0.07 * i }))
  const trained = (weights: number[]) => weights.map((w, i) => ({ d: shiftDay(LAST, (i - weights.length + 1) * 5), entries: [{ id: '0025', sets: [{ w, r: 5, done: true }] }] }))

  it('read weight over at least 21 days', () => {
    const S = me({ bodyweight: weighed() })
    expect(week(diary([]), S).weightDays).toBe(21)
    expect(week(diary([]), S).weight).toBeCloseTo(-0.49, 2)
    expect(foodTrends(diary([]), S, TODAY, 4).weightDays).toBe(28)
  })
  it('leave weight out with Body switched off', () => {
    expect(week(diary([]), { ...me({ bodyweight: weighed() }), modules: { body: false } } as CoachState).weight).toBeNull()
  })
  it('say nothing without enough data', () => {
    const r = week(diary([]))
    expect(r.weight).toBeNull()
    expect(r.lifts).toBeNull()
  })
  it('count lifts up, steady and down across the range', () => {
    const lifts = (weights: number[]) => foodTrends(diary([]), me({ workouts: trained(weights) }), TODAY, 4).lifts
    expect(lifts([60, 60, 62.5, 65, 65])).toEqual({ up: 1, steady: 0, down: 0 })
    expect(lifts([60, 60, 60, 60, 60])).toEqual({ up: 0, steady: 1, down: 0 })
    expect(lifts([60, 60, 60, 50, 50])).toEqual({ up: 0, steady: 0, down: 1 })
  })
  it('call a lift down when it slid after an early best', () => {
    expect(foodTrends(diary([]), me({ workouts: trained([100, 102, 100, 98, 96, 94, 92, 90, 88]) }), TODAY, 12).lifts).toEqual({ up: 0, steady: 0, down: 1 })
  })
  it('look at all of 12 weeks, and at 4 weeks for the short ranges', () => {
    const old = [60, 60, 65, 65].map((w, i) => ({ d: shiftDay(TODAY, -80 + i * 7), entries: [{ id: '0025', sets: [{ w, r: 5, done: true }] }] }))
    const r = foodTrends(diary([]), me({ workouts: old }), TODAY, 12)
    expect(r.lifts).toEqual({ up: 1, steady: 0, down: 0 })
    expect(r.liftDays).toBe(84)
    expect(week(diary([])).liftDays).toBe(28)
  })
  it('need weigh-ins across most of a long range, and recent ones', () => {
    const at = (first: number, n: number) => me({ bodyweight: Array.from({ length: n }, (_, i) => ({ d: shiftDay(TODAY, first + i), w: 85 - 0.1 * i })) })
    expect(foodTrends(diary([]), at(-80, 11), TODAY, 12).weight).toBeNull()
    expect(foodTrends(diary([]), at(-11, 11), TODAY, 12).weight).toBeNull()
    expect(foodTrends(diary([]), at(-80, 50), TODAY, 12).weight).toBeNull()
    expect(foodTrends(diary([]), at(-60, 60), TODAY, 12).weight).toBeCloseTo(-0.7, 2)
  })
})
