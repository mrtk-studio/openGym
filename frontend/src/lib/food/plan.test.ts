// Targets and the weekly check-in, on top of a diary and the profile's own weigh-ins and goals.
import { describe, expect, it } from 'vitest'
import { answersOf, checkIn, kept, limited, paceOf, problem, rangeAround, setupOf, targetOn } from './plan.ts'
import type { Profile } from './plan.ts'
import { shiftDay } from './diary.ts'
import type { FoodDocs, Item } from './types.ts'

const TODAY = '2026-12-31', YEAR = 2026
const v = { kcal: 2150, protein: 160, carbs: 200, fat: 70, fibre: null, sugar: null, satFat: null, sodium: null }
const setup = { kind: 'setup', heightCm: 180, activity: 'sitting', trainingDays: 4, t: 1 }
const target = { kcal: 2200, protein: 160, carbs: 220, fat: 75 }
const me = (over: Partial<Profile> = {}): Profile => ({ sex: 'male', birthYear: 1990, unit: 'kg', bodyweight: [], week: {}, workouts: [], targetW: null, rateGoal: { dir: 'lose', by: 'w', lo: 0.2, hi: 0.4 }, ...over })
const main = (items: Record<string, unknown>): FoodDocs => ({ main: { items: items as Record<string, Item> } })

/** `days` of eating 2,150 kcal and weighing in, up to yesterday, while losing 0.3 kg a week. */
function lived(days: number, items: Record<string, unknown> = {}, eat: (i: number) => object | null = () => ({})) {
  const docs = main({ setup, 'target:2026-10-01': { kind: 'target', d: '2026-10-01', ...target, t: 1 }, ...items })
  const bodyweight = []
  for (let i = days; i >= 1; i--) {
    const d = shiftDay(TODAY, -i)
    const over = eat(i)
    if (over) (docs[d.slice(0, 7)] ??= { items: {} }).items['e' + i] = { src: 'quick', name: '', v, d, meal: 'lunch', at: 1, t: 1, ...over } as Item
    bodyweight.push({ d, w: Math.round((85 + 0.3 * i / 7) * 100) / 100 })
  }
  return { docs, S: me({ bodyweight }) }
}

describe('a target', () => {
  const docs = main({
    'target:2026-12-01': { kind: 'target', d: '2026-12-01', ...target, t: 1 },
    'target:2026-12-20': { kind: 'target', d: '2026-12-20', ...target, kcal: 2100, t: 1 },
    'target:2026-12-25': { t: 5, gone: true },
    'target:2026-12-29': { kind: 'target', d: '2026-12-29', kcal: null, protein: null, carbs: null, fat: null, t: 1 },
  })
  it('holds from its day on, and past days keep the one they had', () => {
    expect(targetOn(docs, '2026-11-30')).toBeNull()
    expect(targetOn(docs, '2026-12-19')?.kcal).toBe(2200)
    expect(targetOn(docs, '2026-12-28')?.kcal).toBe(2100)
  })
  it('can be taken away from a day on', () => { expect(targetOn(docs, '2026-12-30')).toBeNull() })
  it('that cannot be read is passed over', () => {
    expect(targetOn(main({ 'target:2026-12-01': { kind: 'target', d: '2026-12-01', kcal: 'lots', t: 1 } }), TODAY)).toBeNull()
    expect(targetOn(main({ x: { kind: 'target', d: '2026-12-01', kcal: 2000, protein: 'x', t: 1 } }), TODAY)).toEqual({ kcal: 2000, protein: null, carbs: null, fat: null })
  })
})

describe('the answers', () => {
  it('start with what the app knows', () => {
    const S = me({ unit: 'lb', bodyweight: [{ d: '2026-12-01', w: 190 }], week: { 1: ['a'], 3: ['b'], 5: [] }, targetW: 175 })
    expect(answersOf(main({}), S)).toMatchObject({ sex: 'male', birthYear: 1990, heightCm: null, weight: 190, activity: 'sitting', trainingDays: 2, expecting: false, goal: 'lose', goalWeight: 175 })
    expect(answersOf(main({ setup: { ...setup, average: true } }), S)).toMatchObject({ sex: 'average', heightCm: 180, trainingDays: 4 })
  })
  it('take the direction from the goal weight when there is no weekly range', () => {
    const S = me({ rateGoal: null, bodyweight: [{ d: '2026-12-01', w: 80 }] })
    expect([75, 85, 80, null].map(targetW => answersOf(main({}), { ...S, targetW }).goal)).toEqual(['lose', 'gain', 'hold', 'hold'])
  })
  it('are complete only once every question was answered', () => {
    const S = me({ bodyweight: [{ d: '2026-12-01', w: 80 }] })
    expect(setupOf(main({ setup }), S)).toMatchObject({ sex: 'male', birthYear: 1990, heightCm: 180, activity: 'sitting' })
    expect(setupOf(main({}), S)).toBeNull()
    expect(setupOf(main({ setup: { kind: 'setup', heightCm: 180, expecting: false, t: 1 } }), S)).toBeNull()
    expect(setupOf(main({ setup }), { ...S, sex: undefined })).toBeNull()
    // From a newer version: not something to calculate with.
    expect(setupOf(main({ setup: { ...setup, activity: 'athlete' } }), S)).toBeNull()
    expect(answersOf(main({ setup: { ...setup, activity: 'athlete' } }), S).activity).toBe('sitting')
  })
  it('allow no suggestion under 18, pregnant or breastfeeding', () => {
    expect(limited({ birthYear: 2008, expecting: false }, YEAR)).toBe(true)
    expect(limited({ birthYear: 2007, expecting: false }, YEAR)).toBe(false)
    expect(limited({ birthYear: 1990, expecting: true }, YEAR)).toBe(true)
  })
  it('have to agree about the goal weight', () => {
    expect(problem('lose', 80, 85)).toBe('above')
    expect(problem('gain', 80, 75)).toBe('below')
    expect(problem('lose', 80, 75)).toBeNull()
    expect(problem('hold', 80, 75)).toBeNull()
    expect(problem('lose', 80, null)).toBeNull()
  })
})

describe('the weekly range of the app', () => {
  it('gives its middle as the pace, in kg', () => {
    expect(paceOf({ dir: 'lose', by: 'w', lo: 0.56, hi: 0.84 }, 86, 'lb')).toBeCloseTo(-0.7 * 0.4536, 3)
    expect(paceOf({ dir: 'gain', by: '%', lo: 0.1, hi: 0.3 }, 80, 'kg')).toBeCloseTo(0.16)
    expect(paceOf({ dir: 'hold', by: '%', lo: 0, hi: 0.25 }, 80, 'kg')).toBe(0)
    expect(paceOf(null, 80, 'kg')).toBeNull()
  })
  it('is made around a pace picked here', () => {
    expect(rangeAround('lose', 0.7)).toEqual({ dir: 'lose', by: 'w', lo: 0.56, hi: 0.84 })
    expect(rangeAround('hold', 0)).toEqual({ dir: 'hold', by: '%', lo: 0, hi: 0.25 })
  })
})

describe('the weekly check-in', () => {
  it('shows what happened, the new estimate and a new target', () => {
    const { docs, S } = lived(56)
    const c = checkIn(docs, S, TODAY)
    expect(c).toMatchObject({ kind: 'ready', intake: 2150, now: 2200, steady: expect.any(Boolean) })
    if (c?.kind !== 'ready') throw new Error()
    expect(c.perWeek).toBeCloseTo(-0.3, 1)
    // 2,150 eaten and 0.3 kg a week lost: about 330 kcal a day came from the body.
    expect(Math.abs(c.burn - 2480)).toBeLessThan(60)
    expect(c.target.kcal).toBeGreaterThanOrEqual(1500)
    expect(c.target.protein).toBe(160)
  })
  it('says what is missing', () => {
    expect(checkIn(...both(lived(2)), TODAY)).toEqual({ kind: 'waiting', days: 5, weighIns: 1, spread: false })
    const once = lived(12); once.S.bodyweight = once.S.bodyweight.slice(-4)
    expect(checkIn(...both(once), TODAY)).toEqual({ kind: 'waiting', days: 0, weighIns: 0, spread: true })
    expect(checkIn(...both(lived(12)), TODAY)).toEqual({ kind: 'waiting', days: 0, weighIns: 0, spread: false })
  })
  it('counts only full days: all calories known, and enough of them', () => {
    const half = lived(40, {}, i => (i % 2 ? { v: { ...v, kcal: 700 } } : { v: { ...v, kcal: null } }))
    expect(checkIn(...both(half), TODAY)).toMatchObject({ kind: 'waiting', days: 7 })
    // Over 800 kcal, but less than 40 % of the target.
    const low = lived(40, {}, () => ({ v: { ...v, kcal: 860 } }))
    expect(checkIn(...both(low), TODAY)).toMatchObject({ kind: 'waiting', days: 7 })
  })
  it('does not speak of the last weeks when nothing was logged in them', () => {
    expect(checkIn(...both(lived(60, {}, i => (i > 10 ? {} : null))), TODAY)?.kind).toBe('waiting')
  })
  it('comes once a week, whatever was decided', () => {
    const asked = (d: string) => checkIn(...both(lived(56, { ['checkin:' + d]: { kind: 'checkin', d, status: 'skipped', burn: 2400, t: 1 } })), TODAY)
    expect(asked('2026-12-25')).toBeNull()
    expect(asked('2026-12-24')).toMatchObject({ kind: 'ready', burnWas: 2400 })
  })
  it('is not there without a target, without the answers, or when no advice is given', () => {
    const { docs, S } = lived(56)
    expect(checkIn({ ...docs, main: { items: { setup: setup as Item } } }, S, TODAY)).toBeNull()
    expect(checkIn(docs, { ...S, sex: undefined }, TODAY)).toBeNull()
    expect(checkIn(docs, { ...S, rateGoal: null }, TODAY)).toBeNull()
    expect(checkIn(docs, { ...S, birthYear: 2009 }, TODAY)).toBeNull()
    expect(checkIn(...both(lived(56, { setup: { ...setup, expecting: true } })), TODAY)).toBeNull()
    expect(checkIn(...both(lived(56, { setup: { ...setup, paused: true } })), TODAY)).toEqual({ kind: 'paused' })
  })
  it('holds the weight once the goal is reached, and works in lb', () => {
    const { docs, S } = lived(56)
    const there = checkIn(docs, { ...S, targetW: 86 }, TODAY)
    const onTheWay = checkIn(docs, S, TODAY)
    if (there?.kind !== 'ready' || onTheWay?.kind !== 'ready') throw new Error()
    expect(there.reached).toBe(true)
    expect(there.target.kcal).toBeGreaterThan(onTheWay.target.kcal)
    const lb = checkIn(docs, { ...S, unit: 'lb', bodyweight: S.bodyweight.map(b => ({ ...b, w: b.w / 0.45359237 })), rateGoal: { dir: 'lose', by: 'w', lo: 0.44, hi: 0.88 } }, TODAY)
    if (lb?.kind !== 'ready') throw new Error()
    expect(Math.abs(lb.burn - onTheWay.burn)).toBeLessThan(3)
    expect(lb.perWeek).toBeCloseTo(onTheWay.perWeek / 0.45359237, 1)
  })
})
const both = (x: { docs: FoodDocs; S: Profile }) => [x.docs, x.S] as const

describe('what is stored', () => {
  it('is not mistaken for a food or a saved meal', () => {
    const { docs } = lived(1)
    expect(kept(docs, 'setup')).toMatchObject({ heightCm: 180 })
    expect(kept(docs, 'nothing')).toBeUndefined()
  })
})
