// @vitest-environment happy-dom
// The note on Today, under Progress. The note itself is lib/today-note.js and tested there; this is about
// the card: it is there without the Coach, never polls a server that has none, opens the Coach
// when something is waiting, and leaves Home as it was when there is nothing to say.
import React, { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { useStore } from '../store/useStore.js'
import { isoOf } from '../lib/format.js'
import { setLang } from '../lib/i18n.js'
import { CONSENT_VERSION } from '../lib/coach.js'
import { useCoachStatus } from '../lib/coach-api.js'
import { log, profile, push } from '../lib/today-fixtures.js'
import Home from './Home.jsx'

const nav = vi.hoisted(() => vi.fn())
vi.mock('react-router-dom', () => ({ useNavigate: () => nav }))
vi.mock('../sheets.jsx', () => ({
  starterPlanSheet: vi.fn(), bwSheet: vi.fn(), goalSheet: vi.fn(), dayOverrideSheet: vi.fn(),
  calendarSheet: vi.fn(), startFlow: vi.fn(), bwDeltaColor: () => '', weighInsSheet: vi.fn(),
  exerciseDetailSheet: vi.fn(), exerciseHistorySheet: vi.fn(), workoutDetailSheet: vi.fn(),
}))
vi.mock('../lib/coach-api.js', () => ({ useCoachStatus: vi.fn(() => ({ pending: null })) }))

const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return isoOf(d) }
const everyDay = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, ['push']]))
const setS = (over = {}, rest = {}) => useStore.setState(s => ({
  S: { ...s.S, ...profile({ week: everyDay, workouts: [log(yesterday(), 100, 8)], layout: null, modules: null, ...over }) }, user: null, config: null, ...rest,
}))

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  nav.mockClear()
  useCoachStatus.mockReset().mockReturnValue({ pending: null })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })
const mount = () => act(() => root.render(<Home />))
const note = () => host.querySelector('.m1-note')

it('shows the progression note with the Coach off', () => {
  setS()
  mount()
  expect(note().textContent).toBe('Training noteBarbell bench press: Every rep last time. 2.5 kg more.')
  expect(note().querySelector('button')).toBeNull()
  expect(useCoachStatus).toHaveBeenCalledWith(false)
})
it('opens the Coach when a review is waiting', () => {
  const change = { id: 'c1', type: 'sets', target: { routineId: push.id, exId: '0025' }, before: 3, after: 4, why: 'x' }
  useCoachStatus.mockReturnValue({ pending: { id: 'p', kind: 'review', changes: [change] } })
  setS({ coach: { consent: { agreedAt: 1, version: CONSENT_VERSION } } }, { user: { name: 'Robin' }, config: { coach: { enabled: true } } })
  mount()
  expect(useCoachStatus).toHaveBeenCalledWith(true)
  expect(note().textContent).toContain('Coach has 1 suggestion for your plan.')
  act(() => note().querySelector('button').click())
  expect(nav).toHaveBeenCalledWith('/coach')
})
it('drops the Coach card when the Coach is switched off', () => {
  useCoachStatus.mockReturnValue({ pending: { id: 'p', kind: 'create' } })
  setS({ coach: { consent: { agreedAt: 1, version: CONSENT_VERSION } } }, { user: { name: 'Robin' }, config: { coach: { enabled: true } } })
  mount()
  expect(note().textContent).toContain('Your plan is ready')
  act(() => useStore.setState({ config: {} }))
  expect(note().textContent).toContain('Training note')
})
it('does not poll the Coach for someone who never agreed to it', () => {
  setS({ coach: null }, { user: { name: 'Robin' }, config: { coach: { enabled: true } } })
  mount()
  expect(useCoachStatus).toHaveBeenCalledWith(false)
  expect(useCoachStatus).not.toHaveBeenCalledWith(true)
})
it('keeps Home up when the history holds an entry without sets', () => {
  setS({ workouts: [log(yesterday(), 100, 8, { entries: [{ id: '0025' }] })] })
  mount()
  expect(host.querySelector('.m1-hero')).not.toBeNull()
})
it('sits right under Progress, in the look of the other tiles', () => {
  setS()
  mount()
  expect([...host.querySelectorAll('.m1-sec')].map(h => h.textContent)).toEqual(['Progress', 'Training note'])
  expect(note().querySelector('.m1-tile')).not.toBeNull()
  expect(host.querySelectorAll('.today-secondary .card.today-note')).toHaveLength(0)
})
it('can be hidden like every other card', () => {
  setS({ layout: { home: { hidden: ['note'] } } })
  mount()
  expect(note()).toBeNull()
})
it('is gone with the Coach module switched off, when it came from the Coach', () => {
  useCoachStatus.mockReturnValue({ pending: { id: 'p', kind: 'create' } })
  setS({ coach: { consent: { agreedAt: 1, version: CONSENT_VERSION } }, modules: { coach: false } }, { user: { name: 'Robin' }, config: { coach: { enabled: true } } })
  mount()
  expect(useCoachStatus).not.toHaveBeenCalledWith(true)
  expect(note().textContent).not.toContain('Your plan is ready')
})
it('leaves Home alone when there is no note', () => {
  setS({ workouts: [log(yesterday(), 100, 5)] })
  mount()
  expect(note()).toBeNull()
})
it('does not greet a newcomer twice', () => {
  setS({ routines: [], week: {}, workouts: [] })
  mount()
  expect(note()).toBeNull()
})
it('follows the language, whose pack lands after the first render', async () => {
  setS()
  mount()
  await act(() => setLang('fr'))
  expect(note().textContent).toContain('Note d’entraînement')
  expect(note().textContent).toMatch(/ : Toutes les répétitions/)
  expect(note().textContent).not.toContain('Every rep')
  await act(() => setLang('en'))
})
