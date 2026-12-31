import { describe, expect, it } from 'vitest'
import { exerciseProgress, usualMinutes, volumeOfWeek } from './today-progress.js'

const BENCH = '0025', RAISE = '0334', RUN = '0685'
const M = 60000
const w = (d, id, sets, over = {}) => ({ id: d + id, d, start: 1e12, end: 1e12 + 50 * M, routineIds: ['a'], entries: [{ id, sets: sets.map(([kg, r, extra]) => ({ w: kg, r, done: true, ...extra })) }], ...over })

describe('exerciseProgress', () => {
  it('follows the best weight of the first of today’s exercises that can be compared', () => {
    const S = { unit: 'kg', workouts: [w('2026-01-05', BENCH, [[70, 8], [72.5, 5]]), w('2026-01-01', BENCH, [[70, 8]]), w('2026-01-06', RAISE, [[8, 12]])] }
    expect(exerciseProgress(S, [RAISE, BENCH])).toEqual({ id: BENCH, best: 72.5, change: 2.5, points: [{ d: '2026-01-01', w: 70, r: 8 }, { d: '2026-01-05', w: 72.5, r: 5 }] })
  })
  it('keeps the best when a lighter day follows, and calls that no change', () => {
    const S = { workouts: [90, 80, 80, 80, 80, 75].map((kg, i) => w('2026-01-0' + (i + 1), BENCH, [[kg, 5]])) }
    expect(exerciseProgress(S)).toMatchObject({ best: 90, change: 0 })
  })
  it('counts the change from the best of before the last sessions, not from a light one', () => {
    const S = { workouts: [100, 60, 70, 80, 90, 102.5].map((kg, i) => w('2026-01-0' + (i + 1), BENCH, [[kg, 5]])) }
    expect(exerciseProgress(S)).toMatchObject({ best: 102.5, change: 2.5 })
  })
  it('leaves warm-ups and unticked sets out', () => {
    const S = { workouts: [w('2026-01-01', BENCH, [[100, 1, { phase: 'warmup' }], [60, 8]]), w('2026-01-02', BENCH, [[120, 1, { done: false }], [62.5, 8]])] }
    expect(exerciseProgress(S).points.map(x => x.w)).toEqual([60, 62.5])
  })
  it('is null with nothing to compare', () => {
    expect(exerciseProgress({ workouts: [] })).toBeNull()
    expect(exerciseProgress({ workouts: [w('2026-01-01', BENCH, [[60, 8]])] }, [BENCH])).toBeNull()
    expect(exerciseProgress({ workouts: ['2026-01-01', '2026-01-02'].map(d => ({ d, entries: [{ id: RUN, sets: [{ min: 20, done: true }] }] })) })).toBeNull()
  })
})

describe('usualMinutes', () => {
  const s = (min, ids = ['a']) => ({ routineIds: ids, start: 1e12, end: 1e12 + min * M })
  it('is the median of the sessions of exactly these routines', () => {
    expect(usualMinutes([s(50), s(58), s(90), s(20, ['b']), s(80, ['a', 'b'])], ['a'])).toBe(58)
    expect(usualMinutes([s(80, ['a', 'b'])], ['b', 'a'])).toBe(80)
  })
  it('ignores a session with no length or one left open overnight, and is null without history', () => {
    expect(usualMinutes([s(0), s(900)], ['a'])).toBeNull()
    expect(usualMinutes([], ['a'])).toBeNull()
    expect(usualMinutes([s(40, [])], [])).toBeNull()
  })
})

it('volumeOfWeek adds up only the week the day is in', () => {
  const list = [w('2026-01-05', BENCH, [[50, 10]]), w('2026-01-11', BENCH, [[10, 10]]), w('2026-01-04', BENCH, [[100, 10]])]
  expect(volumeOfWeek(list, '2026-01-07', 1)).toBe(600)
})
