import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { weekDays, recoveryOf, volumeOf, progressOf } from './today-metrics.js'
import { EXIDX } from './exercises.js'
import { musclesOf } from './muscles.js'
import { NOW, ISO, bench, push, log, profile } from './today-fixtures.js'

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW) })
afterEach(() => vi.useRealTimers())

it('marks logged, current and upcoming days', () => {
  const S = profile({ week: { 3: ['push'], 5: ['push'] }, workouts: [log('2026-12-28', 100, 8)] })
  expect(weekDays(S, ISO).map(d => d.state)).toEqual(['done', 'off', 'today', 'off', 'planned', 'off', 'off'])
})
it('does not show a planned day that went by as still planned', () => {
  expect(weekDays(profile({ week: { 1: ['push'] } }), ISO)[0].state).toBe('off')
})
it('starts the week on Sunday when the profile does', () => {
  expect(weekDays(profile({ weekStart: 0 }), ISO).map(d => d.label)).toEqual(['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'])
})

it('reports time since the lead muscle was trained', () => {
  const since = d => recoveryOf(profile({ workouts: [log(d, 100, 8)] }), [push], NOW)
  expect(since('2026-12-27')).toEqual({ muscle: 'Chest', elapsedLabel: '72h', source: 'workout-history-derived' })
  expect(since('2026-12-25').elapsedLabel).toBe('5d')
})
it('looks past a deleted exercise and cardio for the lead muscle', () => {
  const S = profile({ workouts: [log('2026-12-27', 100, 8)] })
  const cardio = Object.values(EXIDX).find(e => Object.entries(musclesOf(e)).sort((a, b) => b[1] - a[1])[0]?.[0] === 'cardiovascular system')
  expect(recoveryOf(S, [{ ...push, ex: [{ id: 'gone' }, { id: cardio.id }, bench] }], NOW).muscle).toBe('Chest')
  expect(recoveryOf(S, [{ ...push, ex: [{ id: cardio.id }] }], NOW)).toBeNull()
})
it('has no recovery context without history or a routine', () => {
  expect(recoveryOf(profile(), [push], NOW)).toBeNull()
  expect(recoveryOf(profile({ workouts: [log('2026-12-27', 100, 8)] }), [], NOW)).toBeNull()
})

it('compares volume with the same part of last week', () => {
  // Last Friday's session falls after the same weekday, so it must not count.
  const S = profile({ workouts: [log('2026-12-21', 100, 8), log('2026-12-25', 200, 8), log('2026-12-28', 110, 8)] })
  expect(volumeOf(S, ISO)).toEqual({ valueLabel: '2,640 kg', exactLabel: '2,640 kg', changeLabel: '+10%' })
})
it('does not hold an untrained morning against last week’s session', () => {
  // Last Wednesday was trained; this Wednesday has not been yet.
  const before = [log('2026-12-21', 100, 8), log('2026-12-23', 100, 8), log('2026-12-28', 100, 8)]
  expect(volumeOf(profile({ workouts: before }), ISO).changeLabel).toBe('0%')
  expect(volumeOf(profile({ workouts: [...before, log(ISO, 150, 8)] }), ISO).changeLabel).toBe('+25%')
})
it('shortens a large volume and keeps the exact one', () => {
  expect(volumeOf(profile({ workouts: [log('2026-12-28', 1184, 8)] }), ISO)).toMatchObject({ valueLabel: '28.4K kg', exactLabel: '28,416 kg' })
})
it('gives no percentage without a comparable week, and nothing without volume', () => {
  expect(volumeOf(profile({ workouts: [log('2026-12-28', 110, 8)] }), ISO).changeLabel).toBeNull()
  expect(volumeOf(profile(), ISO)).toBeNull()
})

it('shows the last sessions of the lift trained today', () => {
  const p = progressOf(profile({ workouts: [log('2026-12-21', 100, 8), log('2026-12-28', 102.5, 8)] }), [push], ISO)
  expect(p).toMatchObject({ exercise: 'Barbell Bench Press', unit: 'kg', load: 102.5, reps: 8, changeLabel: '+2.5 kg' })
  expect(p.sessions).toEqual([{ load: 100, heightPercent: 28 }, { load: 102.5, heightPercent: 86 }])
})
it('reports reps when the weight did not move, and a drop as a drop', () => {
  const change = (a, b) => progressOf(profile({ workouts: [log('2026-12-21', ...a), log('2026-12-28', ...b)] }), [push], ISO).changeLabel
  expect(change([100, 6], [100, 8])).toBe('+2 reps')
  expect(change([100, 7], [100, 8])).toBe('+1 rep')
  expect(change([100, 8], [95, 8])).toBe('−5 kg')
  expect(change([100, 8], [100, 8])).toBeNull()
})
it('falls back to the most trained lift when today has none to show', () => {
  const S = profile({ workouts: [log('2026-12-21', 100, 8), log('2026-12-28', 102.5, 8)] })
  expect(progressOf(S, [{ id: 'x', name: 'New', ex: [{ ...bench, id: '0047' }] }], ISO).exercise).toBe('Barbell Bench Press')
  expect(progressOf(S, [], '2027-06-30')).toBeNull()
})
it('has no progress to show for bodyweight-only or single-session training', () => {
  expect(progressOf(profile({ workouts: [log('2026-12-21', 0, 8), log('2026-12-28', 0, 10)] }), [push], ISO)).toBeNull()
  expect(progressOf(profile({ workouts: [log('2026-12-28', 100, 8)] }), [push], ISO)).toBeNull()
})
