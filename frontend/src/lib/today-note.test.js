import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { todayNote } from './today-note.js'
import { NOW, bench, push, log, profile } from './today-fixtures.js'

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW) })
afterEach(() => vi.useRealTimers())

const ctx = (over = {}) => ({ routines: [push], left: over.routines || [push], pending: null, ...over })
const review = changes => ({ id: 'p', kind: 'review', changes })
const setsChange = (exId, id = 'c1') => ({ id, type: 'sets', target: { routineId: 'push', exId }, before: 3, after: 4, why: 'x' })
const cleared = () => profile({ workouts: [log('2026-12-28', 100, 8)] })
const rising = dates => profile({ workouts: dates.map((d, i) => log(d, 100 + 2.5 * i, 8)) })

it('explains a weight increase in the engine’s own words', () => {
  expect(todayNote(cleared(), ctx())).toEqual({
    source: 'progression', title: 'Training note', text: 'Barbell Bench Press: Every rep last time. 2.5 kg more.', cta: null, to: null })
})
it('puts a deload ahead of an increase', () => {
  const S = profile({ workouts: ['2026-12-21', '2026-12-24', '2026-12-28'].map(d => log(d, 100, 5)) })
  // An earlier exercise that goes up must not hide the later one that backs off.
  const other = { ...bench, id: '0047' }
  S.workouts.at(-1).entries.push({ ...log('2026-12-28', 60, 8).entries[0], id: '0047' })
  const routine = { ...push, ex: [other, bench] }
  S.routines = [routine]
  expect(todayNote(S, ctx({ routines: [routine] })).text).toBe('Barbell Bench Press: Stuck for 3 sessions. Epley deload to 90 kg for 8 reps.')
})
it('puts a waiting Coach review first', () => {
  const note = todayNote(cleared(), ctx({ pending: review([setsChange('0025')]) }))
  expect(note).toEqual({ source: 'coach', title: 'Coach', text: 'Coach has 1 suggestion for your plan.', cta: 'Review', to: '/coach' })
  expect(todayNote(cleared(), ctx({ pending: review([setsChange('0025'), setsChange('0025', 'c2')]) })).text).toBe('Coach has 2 suggestions for your plan.')
})
it('ignores Coach suggestions that no longer match the plan', () => {
  expect(todayNote(cleared(), ctx({ pending: review([setsChange('9999')]) })).source).toBe('progression')
})
it('announces a waiting plan and a waiting workout review', () => {
  const text = kind => todayNote(cleared(), ctx({ pending: { id: 'p', kind } })).text
  expect(text('create')).toBe('Your plan is ready')
  expect(text('debrief')).toBe('Your workout review is ready.')
})
it('ignores a Coach result of a kind it does not know', () => {
  expect(todayNote(cleared(), ctx({ pending: { id: 'p', kind: 'later' } })).source).toBe('progression')
})
it('reports a run of rising sessions once today is trained', () => {
  const S = rising(['2026-12-21', '2026-12-23', '2026-12-28', '2026-12-30'])
  expect(todayNote(S, ctx({ left: [] }))).toMatchObject({ source: 'history', title: 'Training note', text: 'Barbell Bench Press is up 3 sessions in a row.' })
})
it('does not call two rises a run, nor revive an old one', () => {
  expect(todayNote(rising(['2026-12-21', '2026-12-23', '2026-12-28']), ctx({ left: [] }))).toBeNull()
  expect(todayNote(rising(['2026-11-02', '2026-11-04', '2026-11-06', '2026-11-08']), ctx({ routines: [] }))).toBeNull()
})
it('finds a rising lift on a rest day', () => {
  expect(todayNote(rising(['2026-12-21', '2026-12-23', '2026-12-26', '2026-12-28']), ctx({ routines: [] })).source).toBe('history')
})
it('says nothing when there is nothing to say', () => {
  expect(todayNote(profile({ workouts: [log('2026-12-28', 100, 5)] }), ctx())).toBeNull()
})
it('welcomes someone who has logged nothing', () => {
  expect(todayNote(profile(), ctx())).toMatchObject({ source: 'start', text: 'Your progress will appear as you log workouts.' })
})
it('gives no weight advice for a routine kept out of progression', () => {
  const rehab = { ...push, excludeFromProgression: true }
  expect(todayNote(profile({ routines: [rehab], workouts: [log('2026-12-28', 100, 8)] }), ctx({ routines: [rehab] }))).toBeNull()
})
it('gives no advice about the half of a combined day already done', () => {
  expect(todayNote(cleared(), ctx({ routines: [push, { id: 'legs', name: 'Legs', ex: [] }], left: [{ id: 'legs', name: 'Legs', ex: [] }] }))).toBeNull()
})
