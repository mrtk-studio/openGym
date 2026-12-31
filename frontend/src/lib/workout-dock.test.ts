import { describe, expect, it } from 'vitest'
import { mainAction, openRow, pickStands } from './workout-dock.ts'

const rows = (n: number, done = 0) => Array.from({ length: n }, (_, k) => ({ w: 60, r: 8, done: k < done }))
const entry = (id: string, n: number, done = 0, target: object = { mode: 'reps' }) => ({ id, target, sets: rows(n, done) })
const pick = (idx: number, i: number, r: number, entryId = 'a', n = 1) => ({ entryId, idx, i, rows: r, of: n })
const main = (entries: any[], cur = 0, p: any = null, backfill = false) => mainAction({ entries, cur, pick: p, backfill })

describe('pickStands', () => {
  it('drops the pick when a row is added, removed, or the exercise changes', () => {
    const p = pick(0, 0, 3)
    expect(pickStands([entry('a', 3)], 0, p)).toBe(true)
    expect(pickStands([entry('a', 2)], 0, p)).toBe(false)
    expect(pickStands([entry('b', 3)], 0, p)).toBe(false)
    expect(pickStands([entry('a', 3), entry('b', 3)], 1, p)).toBe(false)
    expect(pickStands([entry('a', 3)], 0, null)).toBe(false)
    expect(pickStands([], 0, p)).toBe(false)
  })
  it('drops the pick when an exercise is removed, also when its twin takes the place', () => {
    const twins = [entry('a', 4), entry('a', 4)]
    expect(pickStands(twins, 0, pick(0, 3, 4, 'a', 2))).toBe(true)
    expect(pickStands(twins.slice(1), 0, pick(0, 3, 4, 'a', 2))).toBe(false)
  })
  it('stands on either exercise of a superset', () => {
    const ss = [{ ...entry('a', 2), sg: 'x' }, { ...entry('b', 2), sg: 'x' }]
    expect(pickStands(ss, 1, pick(0, 0, 2, 'a', 2))).toBe(true)
  })
})

describe('openRow', () => {
  it('is the picked row, else the next open one here, else none', () => {
    const e = [entry('a', 3, 1), entry('b', 2)]
    expect(openRow(e, 0, null)).toEqual({ idx: 0, i: 1, side: null, picked: false })
    expect(openRow(e, 0, pick(0, 0, 3, 'a', 2))).toEqual({ idx: 0, i: 0, side: null, picked: true })
    expect(openRow([entry('a', 2, 2), entry('b', 2)], 0, null)).toBeNull()
  })
})

describe('mainAction', () => {
  it('saves a finished set you opened, and completes an open one', () => {
    const e = [entry('a', 3, 1)]
    expect(main(e, 0, pick(0, 0, 3))).toEqual({ kind: 'save' })
    expect(main(e, 0, pick(0, 2, 3))).toEqual({ kind: 'complete', idx: 0, i: 2, side: null })
    expect(main(e)).toEqual({ kind: 'complete', idx: 0, i: 1, side: null })
  })
  it('takes a left and right set one side at a time', () => {
    const set = (L: boolean, R: boolean) => ({ done: L && R, sides: { L: { w: 1, r: 8, done: L }, R: { w: 1, r: 8, done: R } } })
    const e = (L: boolean, R: boolean) => [{ id: 'a', target: { mode: 'reps' }, sets: [set(L, R), set(false, false)] }]
    expect(main(e(false, false))).toMatchObject({ i: 0, side: 'L' })
    expect(main(e(true, false))).toMatchObject({ i: 0, side: 'R' })
    expect(main(e(false, true), 0, pick(0, 0, 2))).toMatchObject({ i: 0, side: 'L' })
    expect(main(e(true, true), 0, pick(0, 0, 2))).toEqual({ kind: 'save' })
  })
  it('starts a hold, except in a workout logged afterwards', () => {
    const e = [entry('a', 2, 0, { mode: 'time' })]
    expect(main(e)).toEqual({ kind: 'hold', idx: 0, i: 0 })
    expect(main(e, 0, pick(0, 1, 2))).toEqual({ kind: 'hold', idx: 0, i: 1 })
    expect(main(e, 0, null, true)).toEqual({ kind: 'complete', idx: 0, i: 0, side: null })
  })
  it('goes on to the exercise with work left, then finishes', () => {
    expect(main([entry('a', 2), entry('b', 2, 2)], 1)).toEqual({ kind: 'next', idx: 0 })
    expect(main([entry('a', 2, 2)])).toEqual({ kind: 'finish' })
    expect(main([])).toBeNull()
  })
})
