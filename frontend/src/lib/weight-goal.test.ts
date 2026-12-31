import { describe, expect, it } from 'vitest'
import { shiftDay } from './food/diary.ts'
import { mergeStates } from './sync-merge.js'
import { convertStateUnit } from './units.js'
import { averages, contradicts, hold, pastGoals, progress, setGoalWeight, stepsBetween, suggestedStart } from './weight-goal.ts'
import type { WeightState } from './weight-goal.ts'

const TODAY = '2026-12-31'
/** One weigh-in a day over `days` days up to yesterday, from `from` to `to` in a straight line. */
const line = (days: number, from: number, to: number, end = TODAY) =>
  Array.from({ length: days }, (_, i) => ({ d: shiftDay(end, i - days), w: Math.round((from + (to - from) * i / (days - 1)) * 10) / 10 }))
const me = (over: Partial<WeightState> = {}): WeightState => ({ unit: 'lb', bodyweight: [], targetW: 175, rateGoal: null, ...over })

const going = (S: WeightState) => {
  const p = progress(S, TODAY)
  if (p?.kind !== 'going' && p?.kind !== 'reached') throw new Error(`not on the way: ${p?.kind}`)
  return p
}

describe('steps', () => {
  it('stand at round numbers, and the last one is the goal', () => {
    expect(stepsBetween(190, 175, 'lb')).toEqual([185, 180, 175])
    expect(stepsBetween(188.4, 176, 'lb')).toEqual([185, 180, 176])
    expect(stepsBetween(60, 65.5, 'kg')).toEqual([62, 64, 65.5])
  })
  it('are never a sliver away from the start or the goal', () => {
    expect(stepsBetween(185.6, 174, 'lb')).toEqual([180, 174])
    expect(stepsBetween(182, 180, 'lb')).toEqual([180])
    expect(stepsBetween(180, 180, 'lb')).toEqual([])
  })
})

describe('the average', () => {
  it('is of the last seven days, and of three weigh-ins at least', () => {
    const daily = averages(line(10, 190, 190).concat({ d: TODAY, w: 183 }))
    expect(daily.at(-1)).toEqual({ d: TODAY, w: 189 })
    expect(averages([{ d: '2026-12-01', w: 80 }, { d: '2026-12-08', w: 79 }])).toEqual([])
    expect(averages([{ d: '2026-12-01', w: 80 }, { d: '2026-12-08', w: 79 }, { d: '2026-12-15', w: 78 }])).toEqual([{ d: '2026-12-15', w: 79 }])
    // Three in two months say nothing about now.
    expect(averages([{ d: '2026-10-01', w: 80 }, { d: '2026-11-08', w: 79 }, { d: '2026-12-15', w: 78 }])).toEqual([])
  })
})

describe('progress', () => {
  const losing = me({ bodyweight: line(60, 190, 181), weightStart: { d: shiftDay(TODAY, -60), w: 190 } })

  it('ticks what the average has reached, and dates the rest by the trend', () => {
    const p = going(losing)
    expect(p).toMatchObject({ kind: 'going', start: 190, goal: 175, total: 15 })
    expect(p.steps.map(s => s.w)).toEqual([185, 180, 175])
    expect(p.steps[0]!.reached).toBe(true)
    expect(p.steps[0]!.on! > shiftDay(TODAY, -30)).toBe(true)
    expect(p.steps[1]).toMatchObject({ reached: false, on: null })
    // About 1 lb a week, 1.4 to go by the average.
    expect(p.steps[1]!.around! > shiftDay(TODAY, 6) && p.steps[1]!.around! < shiftDay(TODAY, 14)).toBe(true)
    expect(p.steps[2]!.around! > p.steps[1]!.around!).toBe(true)
    expect(p.done).toBeCloseTo(8.5, 0)
    expect(p.next).toBe(p.steps[1])
  })
  it('does not count one light morning, and keeps a step when the weight goes back up', () => {
    const light = me({ ...losing, bodyweight: [...line(60, 190, 181), { d: TODAY, w: 174 }] })
    expect(going(light).steps[1]!.reached).toBe(false)
    const back = me({ ...losing, bodyweight: [...line(50, 190, 183, shiftDay(TODAY, -10)), ...line(10, 187, 188)] })
    expect(going(back).steps[0]!.reached).toBe(true)
    expect(going(back).steps[1]!.around).toBeNull()
  })
  it('names no date when steady, too far out, or with too few weigh-ins', () => {
    const start = { d: shiftDay(TODAY, -30), w: 190 }
    for (const bodyweight of [line(30, 188, 188), line(30, 190, 189.6), line(4, 188, 186)])
      expect(going(me({ bodyweight, weightStart: start })).steps.every(s => s.around === null)).toBe(true)
  })
  it('leaves out the day of a step that was behind the first weigh-ins already', () => {
    const p = going(me({ bodyweight: line(20, 184, 183), weightStart: { d: shiftDay(TODAY, -20), w: 195 } }))
    expect(p.steps.slice(0, 3)).toMatchObject([{ w: 190, reached: true, on: null }, { w: 185, reached: true, on: null }, { w: 180, reached: false }])
  })
  it('works for gaining', () => {
    const p = going(me({ unit: 'kg', targetW: 66, bodyweight: line(40, 60, 63), weightStart: { d: shiftDay(TODAY, -40), w: 60 } }))
    expect(p.steps.map(s => [s.w, s.reached])).toEqual([[62, true], [64, false], [66, false]])
  })
  it('asks for the start of a goal from before, or one it cannot read', () => {
    expect(progress(me({ bodyweight: line(9, 190, 188) }), TODAY)).toEqual({ kind: 'start' })
    expect(progress(me({ targetW: null }), TODAY)).toBeNull()
    expect(progress(me({ bodyweight: line(9, 190, 188), weightStart: { d: 'x', w: Number.NaN } }), TODAY)).toEqual({ kind: 'start' })
  })
  it('has no average after a long gap, instead of an old one', () => {
    const p = going(me({ bodyweight: [...line(20, 190, 186, shiftDay(TODAY, -45)), { d: TODAY, w: 183 }], weightStart: { d: shiftDay(TODAY, -65), w: 190 } }))
    expect(p).toMatchObject({ average: null, done: null })
    const quiet = going(me({ bodyweight: line(20, 190, 186, shiftDay(TODAY, -45)), weightStart: { d: shiftDay(TODAY, -65), w: 190 } }))
    expect(quiet.average).toBeNull()
  })
  it('suggests the real start of a goal that was passed already', () => {
    const S = me({ unit: 'kg', targetW: 80, bodyweight: line(90, 90, 79) })
    expect(suggestedStart(S, TODAY)!.w).toBeGreaterThan(89)
  })
  it('does not look back past an earlier time at the goal', () => {
    const S = me({ unit: 'kg', targetW: 80, bodyweight: [...line(20, 100, 78, shiftDay(TODAY, -200)), ...line(60, 78, 92, shiftDay(TODAY, -60)), ...line(40, 92, 90)] })
    const s = suggestedStart(S, TODAY)!
    expect(s.w).toBeCloseTo(91.8, 0)
    // Another weight typed counts from there too, so the old 78 reaches nothing.
    expect(going({ ...S, weightStart: { d: s.d, w: 95 } }).steps.filter(x => x.reached).map(x => x.w)).toEqual([94, 92])
  })
  it('suggests the furthest average of the last year as the start', () => {
    const S = me({ bodyweight: [...line(20, 200, 200, shiftDay(TODAY, -500)), ...line(10, 192, 192, shiftDay(TODAY, -100)), ...line(20, 188, 185)] })
    expect(suggestedStart(S, TODAY)).toEqual({ d: shiftDay(TODAY, -108), w: 192 })
    expect(suggestedStart(me(), TODAY)).toBeNull()
    expect(suggestedStart(me({ bodyweight: [{ d: TODAY, w: 188 }] }), TODAY)).toEqual({ d: TODAY, w: 188 })
  })
})

describe('changing the goal', () => {
  const start = { d: shiftDay(TODAY, -60), w: 190 }
  it('keeps the start when it only moves', () => {
    const S = me({ bodyweight: line(60, 190, 181), weightStart: start })
    setGoalWeight(S, 170, TODAY)
    expect(S).toMatchObject({ targetW: 170, weightStart: start })
    expect(pastGoals(S)).toEqual([])
  })
  it('starts from now when it turns around, is new, or was removed', () => {
    const S = me({ bodyweight: line(60, 190, 181), weightStart: start })
    setGoalWeight(S, 195, TODAY)
    expect(S.weightStart).toEqual({ d: TODAY, w: 181.5 })
    setGoalWeight(S, null, TODAY)
    expect(S).toMatchObject({ targetW: null, weightStart: null })
    setGoalWeight(S, 175, TODAY)
    expect(S.weightStart).toEqual({ d: TODAY, w: 181.5 })
  })
  it('leaves the start open for a goal from before, and without any weigh-in', () => {
    const S = me({ bodyweight: line(60, 190, 181) })
    setGoalWeight(S, 172, TODAY)
    expect(progress(S, TODAY)).toEqual({ kind: 'start' })
    const empty = me({ targetW: null })
    setGoalWeight(empty, 70, TODAY)
    expect(empty.weightStart).toBeNull()
  })
  it('keeps a reached goal, and starts the next one from now', () => {
    const S = me({ bodyweight: line(60, 190, 174), targetW: 176, weightStart: start })
    expect(progress(S, TODAY)).toMatchObject({ kind: 'reached' })
    setGoalWeight(S, 170, TODAY)
    expect(pastGoals(S)).toMatchObject([{ d: start.d, w: 190, goal: 176 }])
    expect(S.weightStart).toMatchObject({ d: TODAY })
    // The same goal again is no second one.
    setGoalWeight(S, 170, TODAY)
    expect(pastGoals(S)).toHaveLength(1)
  })
  it('holds: the goal is kept as past, and the range with it', () => {
    const S = me({ bodyweight: line(60, 190, 174), targetW: 176, weightStart: start, rateGoal: { dir: 'lose', by: 'w', lo: 0.4, hi: 0.6 } })
    hold(S, TODAY)
    expect(progress(S, TODAY)).toEqual({ kind: 'holding', goal: 176 })
    expect(S.rateGoal).toMatchObject({ dir: 'hold' })
    expect(pastGoals(S)).toHaveLength(1)
    setGoalWeight(S, 170, TODAY)
    expect(pastGoals(S)).toHaveLength(1)
    expect(S.rateGoal).toMatchObject({ dir: 'lose', by: 'w' })
    expect(progress(S, TODAY)!.kind).toBe('going')
  })
  it('leaves the hold when the same goal is set again from away', () => {
    const S = me({ bodyweight: line(60, 181, 181), weightStart: { d: '2026-10-01', w: 175, goal: 175, held: true }, rateGoal: { dir: 'hold', by: '%', lo: 0, hi: 0.25 } })
    expect(contradicts(S, 175)).toMatchObject({ dir: 'lose' })
    setGoalWeight(S, 175, TODAY)
    expect(S).toMatchObject({ weightStart: { d: TODAY, w: 181 }, rateGoal: { dir: 'lose' } })
    // Not holding, the same goal changes nothing, and nothing is announced.
    S.rateGoal = { dir: 'gain', by: 'w', lo: 0.2, hi: 0.3 }
    expect(contradicts(S, 175)).toBeNull()
  })
  it('turns a weekly range that says the opposite, and leaves any other as it is', () => {
    const rateGoal = { dir: 'lose', by: '%', lo: 0.5, hi: 1 }
    const S = me({ bodyweight: line(20, 181, 181), rateGoal })
    expect(contradicts(S, 175)).toBeNull()
    expect(contradicts(S, 190)).toEqual({ dir: 'gain', by: 'w', lo: 0.2, hi: 0.3 })
    setGoalWeight(S, 175, TODAY)
    expect(S.rateGoal).toBe(rateGoal)
    expect(contradicts(me({ bodyweight: line(20, 181, 181), rateGoal: null }), 190)).toBeNull()
  })
})

describe('the stored parts', () => {
  const S = me({ bodyweight: line(60, 190, 174), targetW: 176, weightStart: { d: shiftDay(TODAY, -60), w: 190 } })
  it('move with the unit', () => {
    const one = structuredClone(S)
    setGoalWeight(one, 170, TODAY)
    const kg = convertStateUnit(one, 'kg')
    expect(kg.weightStart!.w!).toBeCloseTo(one.weightStart!.w! / 2.2046, 0)
    expect(pastGoals(kg)[0]!).toMatchObject({ w: 86.2, goal: 79.8 })
  })
  it('do not hold a goal that another device has changed since', () => {
    const a = structuredClone(S)
    hold(a, TODAY)
    expect(progress({ ...a, targetW: 170 }, TODAY)!.kind).toBe('going')
    expect(progress(convertStateUnit(a, 'kg'), TODAY)).toMatchObject({ kind: 'holding' })
  })
  it('keep the finished goals of both devices, once each', () => {
    const a = structuredClone(S), b = structuredClone(S)
    setGoalWeight(a, 170, TODAY); setGoalWeight(b, 168, TODAY)
    b.weightGoals = { ...b.weightGoals, other: { d: '2025-01-01', w: 200, goal: 190, end: '2025-06-01', _ts: 5 } }
    expect(pastGoals(mergeStates({ ...a, _ts: 2 }, { ...b, _ts: 1 })).map(g => g.goal)).toEqual([176, 190])
  })
  it('skip what cannot be read', () => {
    expect(pastGoals(me({ weightGoals: { a: { _ts: 1 }, b: null, c: 'x' } as never }))).toEqual([])
  })
})
