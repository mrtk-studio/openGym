// @vitest-environment happy-dom
// The two quiet Today states (M1 Phase 6). Rest answers "what should I know before my next
// workout?": the next session as nextTrainingDay resolves it. New User answers "how do I start?": three steps, one action, no dashboard.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { useStore } from '../store/useStore.js'
import { startFlow, starterPlanSheet, dayOverrideSheet } from '../sheets.jsx'
import { todayISO, isoOf, fmtDate } from '../lib/format.js'
import { EXIDX } from '../lib/exercises.js'
import { musclesOf } from '../lib/muscles.js'
import { startPickerSheet } from '../components/StartSheets.jsx'
import Home from './Home.jsx'

const nav = vi.fn()
vi.mock('react-router-dom', () => ({ useNavigate: () => nav }))
vi.mock('../components/StartSheets.jsx', async orig => ({ ...(await orig()), startPickerSheet: vi.fn() }))
vi.mock('../sheets.jsx', () => ({
  starterPlanSheet: vi.fn(), bwSheet: vi.fn(), goalSheet: vi.fn(), dayOverrideSheet: vi.fn(),
  calendarSheet: vi.fn(), startFlow: vi.fn(), bwDeltaColor: () => '', weighInsSheet: vi.fn(), exerciseDetailSheet: vi.fn(),
}))

const idFor = slug => Object.keys(EXIDX).find(id => {
  const m = musclesOf(EXIDX[id]); return m[slug] === 1 && Object.values(m).filter(v => v === 1).length === 1
})
const CHEST = idFor('chest'), QUAD = idFor('quadriceps')
const mk = (id, name, n = 2, ex = CHEST) => ({ id, name, emoji: null, ex: Array.from({ length: n }, () => ({ id: ex, sets: 3, reps: 8 })) })
const WD = new Date().getDay()
const wdIn = n => (WD + n) % 7
const daysFromToday = n => { const d = new Date(todayISO() + 'T12:00:00'); d.setDate(d.getDate() + n); return isoOf(d) }
const H = 3600000
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  nav.mockClear(); startFlow.mockClear(); starterPlanSheet.mockClear(); dayOverrideSheet.mockClear()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

const setS = (over = {}) => useStore.setState(s => ({
  S: { ...s.S, routines: [mk('r1', 'Pull', 4)], week: { [wdIn(1)]: ['r1'] }, dayPlan: {}, workouts: [], active: null, queue: null, rotation: null, scheduleMode: null, weighIn: false, ...over },
  user: null,
}))
const mount = () => act(() => root.render(<Home />))
const page = () => host.querySelector('.today')
const when = () => host.querySelector('.td-next small').textContent
const next = () => host.querySelector('.td-next')
const nextNames = () => [next().querySelector('.td-row-v>span').firstChild.textContent]
const go = () => host.querySelector('[data-today-go]')
const button = s => [...host.querySelectorAll('button')].find(b => b.textContent.includes(s))

describe('Rest Today — the next session', () => {
  it('is calm: no main button', () => {
    setS(); mount()
    expect(page().dataset.todayState).toBe('rest')
    expect(host.querySelector('.td-title').textContent).toBe('Rest day')
    expect(go()).toBeNull()
  })

  it('says tomorrow for tomorrow’s session, with its name', () => {
    setS(); mount()
    expect(when()).toBe('Tomorrow')
    expect(nextNames()).toEqual(['Pull'])
  })

  it('names the weekday when the next session is several days away', () => {
    setS({ week: { [wdIn(3)]: ['r1'] } }); mount()
    expect(when()).toBe(WEEKDAYS[wdIn(3)])
  })

  it('combines several routines on the next training day', () => {
    setS({ routines: [mk('r1', 'Pull', 4), mk('r2', 'Core', 3, QUAD)], week: { [wdIn(1)]: ['r1', 'r2'] } }); mount()
    expect(nextNames()).toEqual(['Pull + Core'])
  })

  it('gives long names in full', () => {
    setS({ routines: [mk('r1', 'Upper body hypertrophy', 4), mk('r2', 'Posterior chain', 3, QUAD)], week: { [wdIn(1)]: ['r1', 'r2'] } }); mount()
    expect(nextNames()).toEqual(['Upper body hypertrophy + Posterior chain'])
  })

  it('follows a day override on a later day', () => {
    setS({ week: {}, dayPlan: { [daysFromToday(2)]: 'r1' } }); mount()
    expect(when()).toBe(WEEKDAYS[wdIn(2)])
  })

  it('a rest override on a planned day today is a rest day and still finds the next plan', () => {
    setS({ week: { [WD]: ['r1'], [wdIn(2)]: ['r1'] }, dayPlan: { [todayISO()]: 'rest' } }); mount()
    expect(page().dataset.todayState).toBe('rest')
    expect(when()).toBe(WEEKDAYS[wdIn(2)])
  })

  it('a coach queue that has not started names its first session on the day it starts', () => {
    const SINCE = Date.now() - 86400000
    setS({ week: {}, routines: [mk('r1', 'Pull', 4), mk('r2', 'Legs', 3, QUAD)], queue: { ids: ['r1', 'r2'], since: SINCE, startsOn: daysFromToday(3), label: 'W1' } }); mount()
    expect(page().dataset.todayState).toBe('rest')
    expect(nextNames()).toEqual(['Pull']); expect(when()).toBe(WEEKDAYS[wdIn(3)])
  })

  it('a rotation-managed pass is tomorrow or a date, never a weekday', () => {
    const rot = (startsOn) => ({ queue: { ids: ['r1'], since: Date.now() - 86400000, startsOn, label: 'Rot', rotationId: 'rot', strict: true }, rotation: { id: 'rot', sequence: ['r1'], label: 'Rot' }, scheduleMode: 'rotation', week: {} })
    setS(rot(daysFromToday(1))); mount()
    expect(when()).toBe('Tomorrow')
    setS(rot(daysFromToday(3))); mount()
    expect(when()).toBe(fmtDate(daysFromToday(3), true))
  })

  it('has an intentional no-upcoming state, with a way to Plan and nothing invented', () => {
    setS({ week: {} }); mount()
    expect(page().dataset.todayState).toBe('rest')
    expect(next()).toBeNull()
    expect(host.querySelector('.td-detail').textContent).toBe('Nothing scheduled yet.')
    act(() => { button('Set up in Plan').click() })
    expect(nav).toHaveBeenCalledWith('/plan')
  })

  it('rotation chosen with nothing built has no upcoming session either', () => {
    setS({ week: {}, queue: null, scheduleMode: 'rotation' }); mount()
    expect(next()).toBeNull()
  })

  it('keeps the freestyle door, quiet, below', () => {
    setS(); mount()
    act(() => { host.querySelector('.td-door button').click() })
    expect(startPickerSheet).toHaveBeenCalled()
  })

  it('keeps the week strip, open, and today in it assignable', () => {
    setS(); mount()
    expect(host.querySelectorAll('.td-week .week .wday')).toHaveLength(7)
    act(() => { host.querySelector('.wday.today').click() })
    expect(dayOverrideSheet).toHaveBeenCalledWith(todayISO())
  })
})

describe('Rest Today — a workout already done today', () => {
  const freestyle = { id: 'f', d: todayISO(), start: Date.now() - 2 * H, end: Date.now() - H, routineIds: [], routineId: null, name: 'Freestyle', entries: [] }

  it('says what was done, and what is next, without turning the day into a planned one', () => {
    setS({ workouts: [freestyle] }); mount()
    expect(page().dataset.todayState).toBe('rest')
    expect(host.querySelector('.td-title').textContent).toBe('Freestyle, done')
    expect(nextNames()).toEqual(['Pull'])
  })

  it('a completed scheduled workout is a finished planned day, not a rest day', () => {
    setS({ week: { [WD]: ['r1'] }, workouts: [{ ...freestyle, routineIds: ['r1'], routineId: 'r1', name: 'Pull' }] }); mount()
    expect(page().dataset.todayState).toBe('planned')
    expect(host.querySelector('.td-title').textContent).toBe('Pull, done')
  })
})

describe('New User Today', () => {
  const setNew = (over = {}) => setS({ routines: [], week: {}, workouts: [], bodyweight: [], ...over })

  it('is the welcome: three steps and one primary action', () => {
    setNew(); mount()
    expect(page().dataset.todayState).toBe('new-user')
    const w = host.querySelector('.today-primary section')
    expect(w.getAttribute('aria-label')).toBe('Welcome')
    expect(w.querySelector('.td-title').textContent).toBe("Let's build your first week.")
    expect([...w.querySelectorAll('.td-steps li')].map(li => li.textContent)).toEqual(['1Choose a routine', '2Choose your training days', '3Start your first workout'])
    expect(host.querySelectorAll('[data-today-go]')).toHaveLength(1)
  })

  it('the primary action opens the existing starter-plan chooser', () => {
    setNew(); mount()
    act(() => { go().click() })
    expect(go().textContent).toBe('Choose a routine')
    expect(starterPlanSheet).toHaveBeenCalledTimes(1)
  })

  it('build-your-own goes to Plan and freestyle to the workout picker, both as quiet secondary actions', () => {
    setNew(); mount()
    act(() => { button('Build my own plan').click() })
    expect(nav).toHaveBeenCalledWith('/plan')
    act(() => { button('Train without a plan').click() })
    expect(startPickerSheet).toHaveBeenCalled()
    expect(host.querySelector('.td-alt')).not.toBeNull()
  })

  it('shows no empty analytics: no week, weight, streak or best lift', () => {
    setNew({ weighIn: undefined }); mount()
    expect(host.querySelector('.td-best')).toBeNull()
    expect(host.querySelector('.week')).toBeNull()
    expect(host.textContent).not.toContain('Body weight')
    expect(host.textContent).not.toMatch(/week streak/)
    expect(host.textContent).not.toContain('Recovery')
  })

  it('keeps the gym check-in below the welcome, and drops it with its setting', () => {
    setNew(); mount()
    const w = host.querySelector('.td-steps'), c = button('Check in')
    expect(c).toBeTruthy()
    expect(w.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    setNew({ checkIn: false }); mount()
    expect(host.textContent).not.toContain('Check in')
  })

  it('a freestyle session with no routines is Active, not New User', () => {
    setNew({ active: { id: 'a', name: 'Freestyle', start: Date.now() - 60000, cur: 0, entries: [] } }); mount()
    expect(page().dataset.todayState).toBe('active')
    expect(host.querySelector('.td-steps')).toBeNull()
  })

  it('stops being new the moment a routine exists', () => {
    setNew({ routines: [mk('r1', 'Pull', 2)] }); mount()
    expect(page().dataset.todayState).toBe('rest')
    expect(host.querySelector('.td-steps')).toBeNull()
  })
})
