import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { todayModel, todayStatus } from './today-model.js'
import { fmtDate } from './format.js'
import { NOW, ISO, bench, push, log, profile } from './today-fixtures.js'

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW) })
afterEach(() => vi.useRealTimers())

const model = (S, over = {}) => todayModel(S, { now: NOW, user: { name: 'Robin' }, pending: null, ...over })
const pull = { id: 'pull', name: 'Pull', ex: [{ ...bench, id: '0047' }] }
const running = (over = {}) => ({
  id: 'a', d: ISO, start: NOW - 512000, cur: 0, name: 'Push',
  entries: [{ id: '0025', sets: [{ w: 100, r: 8, done: true }, { w: 100, r: 8, done: false }] }], ...over
})

it('is empty, not broken, for a signed-out newcomer', () => {
  const m = model(profile({ routines: [], week: {} }), { user: null })
  expect(m.state).toBe('new')
  expect(m.existing.profile).toMatchObject({ greeting: 'openGym', initial: null })
  expect(m.existing).toMatchObject({ routine: null, exercises: [], nextWorkout: null })
  expect(m.derived).toEqual({ week: { done: 0, goal: 0 }, recovery: null, volume: null, progress: null, streakWeeks: 0 })
  expect(m.session).toBeNull()
})
it('offers the planned routine', () => {
  const m = model(profile({ workouts: [log('2026-12-28', 100, 8)] }))
  expect(m.state).toBe('planned')
  expect(m.existing.profile).toMatchObject({ greeting: 'Hi Robin', initial: 'R' })
  expect(m.existing.routine).toEqual({ name: 'Push', muscles: 'Chest · Shoulders · Triceps', exerciseCount: 1, durationLabel: '60 min' })
  expect(m.existing.exercises).toEqual([expect.objectContaining({ id: '0025', name: 'Barbell Bench Press', equipment: 'Barbell', prescription: '3 × 8 · 102.5 kg' })])
  expect(m.derived.week).toEqual({ done: 1, goal: 1 })
  expect(m.existing.coach.source).toBe('progression')
})
it('does not guess a duration for a routine never finished', () => {
  expect(model(profile()).existing.routine.durationLabel).toBeNull()
})
it('joins the routines of a combined day', () => {
  const { routine, exercises } = model(profile({ routines: [push, pull], week: { 3: ['push', 'pull'] } })).existing
  expect(routine).toMatchObject({ name: 'Push + Pull', exerciseCount: 2 })
  expect(exercises.map(e => e.id)).toEqual(['0025', '0047'])
})
it('says done, not rest, after today’s session', () => {
  const m = model(profile({ workouts: [log(ISO, 100, 8)] }))
  expect(m.state).toBe('rest')
  expect(m.existing.rest).toEqual({ title: 'Workout done', detail: 'Push' })
})
it('names the next training day on a rest day', () => {
  const m = model(profile({ week: { 5: ['push'] } }))
  expect(m.state).toBe('rest')
  expect(m.existing).toMatchObject({ rest: { title: 'Rest day', detail: '' }, nextWorkout: { name: 'Push', whenLabel: 'Friday' } })
})
it('still offers the plan after a session outside it', () => {
  const free = log(ISO, 100, 8, { routineId: null, routineIds: [], name: 'Freestyle' })
  expect(model(profile({ workouts: [free] })).state).toBe('planned')
})
it('does not offer a routine with nothing in it', () => {
  expect(model(profile({ routines: [{ ...push, ex: [] }] })).state).toBe('rest')
})
it('reads the session in progress', () => {
  const m = model(profile({ active: running() }))
  expect(m.state).toBe('active')
  expect(m.session).toEqual({ elapsed: '8:32', exercise: 'Barbell Bench Press', set: 2, totalSets: 2, completedExercises: 0, totalExercises: 1 })
  expect(m.existing.routine.name).toBe('Push')
})
it('shows the running session even when it is not today’s plan', () => {
  const m = model(profile({ week: {}, active: running({ name: 'Freestyle' }) }))
  expect(m.state).toBe('active')
  expect(m.existing.routine).toMatchObject({ name: 'Freestyle', exerciseCount: 1 })
})
it('dates a past workout being logged instead of timing it', () => {
  const m = model(profile({ active: running({ backfill: true, d: '2026-12-20', start: NOW - 864e6 }) }))
  expect(m.state).toBe('active')
  expect(m.session.elapsed).toBe(fmtDate('2026-12-20', true))
})
it('survives a running session with no exercise yet', () => {
  expect(model(profile({ active: running({ entries: [] }) })).session).toMatchObject({ exercise: '', set: 0, totalSets: 0, totalExercises: 0 })
})
it('does not mistake editing an old workout for training', () => {
  expect(model(profile({ active: { editingWorkoutId: 'w', entries: [] } })).state).toBe('planned')
})
it('reports today’s routines and the session that covered them', () => {
  const done = log(ISO, 100, 8)
  expect(todayStatus(profile({ workouts: [done] }), ISO)).toEqual({ routines: [push], left: [], logged: done })
  expect(todayStatus(profile(), ISO).logged).toBeNull()
})
it('keeps what is left of a half-finished combined day', () => {
  const S = profile({ routines: [push, pull], week: { 3: ['push', 'pull'] }, workouts: [log(ISO, 100, 8)] })
  expect(todayStatus(S, ISO)).toEqual({ routines: [push, pull], left: [pull], logged: null })
  expect(model(S).existing.coach).toBeNull()
})
it('shows the weight the session will open with, not the one the plan was written at', () => {
  const at60 = { ...push, ex: [{ ...bench, weight: 60 }] }
  const workouts = [log('2026-12-28', 100, 8)]
  const shown = r => model(profile({ routines: [r], workouts })).existing.exercises[0].prescription
  expect(shown(at60)).toBe('3 × 8 · 102.5 kg')
  expect(shown({ ...at60, excludeFromProgression: true })).toBe('3 × 8 · 60 kg')
})
it('never changes the profile it reads', () => {
  const S = profile({ workouts: [log('2026-12-28', 100, 8)] }), before = structuredClone(S)
  model(S)
  expect(S).toEqual(before)
})
