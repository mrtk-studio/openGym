// @vitest-environment happy-dom
// A planned day on Today: its title, the week and the main button, wired to the
// effective routines, weekTally and the workout log. The derivations themselves are covered in
// lib/today-session.test.js; here it is what Home hands the components and what Start calls.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { useStore } from '../store/useStore.js'
import { startFlow, starterPlanSheet, dayOverrideSheet, workoutDetailSheet, exerciseHistorySheet } from '../sheets.jsx'
import { todayISO, isoOf } from '../lib/format.js'
import { startPickerSheet } from '../components/StartSheets.jsx'
import Home from './Home.jsx'

const nav = vi.fn()
vi.mock('react-router-dom', () => ({ useNavigate: () => nav }))
vi.mock('../components/StartSheets.jsx', async orig => ({ ...(await orig()), startPickerSheet: vi.fn() }))
vi.mock('../sheets.jsx', () => ({
  starterPlanSheet: vi.fn(), bwSheet: vi.fn(), goalSheet: vi.fn(), dayOverrideSheet: vi.fn(),
  calendarSheet: vi.fn(), startFlow: vi.fn(), bwDeltaColor: () => '', weighInsSheet: vi.fn(), exerciseDetailSheet: vi.fn(), workoutDetailSheet: vi.fn(), exerciseHistorySheet: vi.fn(),
}))

import { EXIDX } from '../lib/exercises.js'
import { musclesOf } from '../lib/muscles.js'

const idFor = slug => Object.keys(EXIDX).find(id => {
  const m = musclesOf(EXIDX[id]); return m[slug] === 1 && Object.values(m).filter(v => v === 1).length === 1
})
const CHEST = idFor('chest'), QUAD = idFor('quadriceps')
const mk = (id, name, n = 2, ex = CHEST) => ({ id, name, emoji: null, ex: Array.from({ length: n }, () => ({ id: ex, sets: 3, reps: 8 })) })
const WD = new Date().getDay()
const H = 3600000
const r7 = () => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][WD]

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  nav.mockClear(); startFlow.mockClear()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

const setS = (over = {}) => useStore.setState(s => ({
  S: { ...s.S, routines: [mk('r1', 'Push', 5)], week: { [WD]: ['r1'] }, dayPlan: {}, workouts: [], active: null, queue: null, rotation: null, scheduleMode: null, weighIn: false, ...over },
  user: null,
}))
const mount = () => act(() => root.render(<Home />))
const hero = () => host.querySelector('.today-primary')
const names = () => { const h = host.querySelector('.td-title'), rows = [...h.querySelectorAll('span')]; return rows.length ? rows.map(e => e.textContent.replace(/^\+ /, '')) : [h.textContent] }
const meta = () => hero().querySelector('.td-detail').textContent
const cta = () => host.querySelector('[data-today-go]')
const week = () => host.querySelector('.td-week')
const finished = (id, ex, endedAgoH, name = 'Push') => ({
  id: 'w' + endedAgoH, d: todayISO(), start: Date.now() - (endedAgoH + 1) * H, end: Date.now() - endedAgoH * H, routineIds: [id], routineId: id, name,
  entries: [{ id: ex, sets: [{ done: true, w: 50, r: 8 }, { done: true, w: 50, r: 8 }, { done: true, w: 50, r: 8 }] }],
})
// A workout long enough ago that it is not part of this calendar week's tally.
const old = w => ({ ...w, d: '2020-01-01' })

describe('Planned Today — the training hero', () => {
  it('shows the session identity and the muscles it works', () => {
    setS(); mount()
    expect(hero().querySelector('section').getAttribute('aria-label')).toBe("Today's training")
    expect(names()).toEqual(['Push'])
    expect(meta()).toBe('Chest, front delts and triceps')
  })

  it('says nothing about duration without history', () => {
    setS(); mount()
    expect(hero().textContent).not.toMatch(/\bmin\b|minutes|duration/i)
  })

  it('says how long the session usually takes, once it has been logged', () => {
    setS({ workouts: [old(finished('r1', CHEST, 72))] }); mount()
    expect(meta()).toBe('Chest, front delts and triceps · About 60 min')
  })

  it('sums the exercises of every effective routine and joins short names into one title', () => {
    setS({ routines: [mk('r1', 'Push', 5), mk('r2', 'Core', 3, QUAD)], week: { [WD]: ['r1', 'r2'] } }); mount()
    expect(names()).toEqual(['Push + Core'])
    expect(host.querySelector('.td-more').textContent).toBe('Show all 8 exercises')
  })

  it('gives long or numerous names a line each instead of an uncontrolled title', () => {
    setS({ routines: [mk('r1', 'Upper body hypertrophy', 4), mk('r2', 'Posterior chain', 3, QUAD), mk('r3', 'Conditioning', 2)], week: { [WD]: ['r1', 'r2', 'r3'] } }); mount()
    expect(names()).toEqual(['Upper body hypertrophy', 'Posterior chain', 'Conditioning'])
    expect(host.querySelector('.td-more').textContent).toBe('Show all 9 exercises')
  })

  it('reads a singular exercise count, and leaves the focus out when no exercise carries muscle data', () => {
    setS({ routines: [{ id: 'r1', name: 'Odd', emoji: null, ex: [{ id: 'not-in-the-catalogue-zz', sets: 3, reps: 8 }] }] }); mount()
    expect(meta()).toBe('1 exercise')
  })

  it('says Rescheduled for a day override', () => {
    setS({ week: {}, dayPlan: { [todayISO()]: 'r1' } }); mount()
    expect(meta()).toContain('· Rescheduled')
  })

  it('Start runs the existing combined-session flow with the effective routine ids', () => {
    setS({ routines: [mk('r1', 'Push', 5), mk('r2', 'Core', 3, QUAD)], week: { [WD]: ['r1', 'r2'] } }); mount()
    expect(cta().textContent).toBe('Start workout')
    act(() => { cta().click() })
    expect(startFlow).toHaveBeenCalledTimes(1)
    expect(startFlow).toHaveBeenCalledWith(['r1', 'r2'])
  })

  it('a completed planned day says so and has no main button; another session is in its details', () => {
    setS({ workouts: [finished('r1', CHEST, 2)] }); mount()
    expect(names()).toEqual(['Push, done'])
    expect([...host.querySelectorAll('.today-primary .td-row')].map(r => r.textContent)).toEqual(['Time60 min', 'Sets3', 'Next workoutPush' + r7()])
    expect(cta()).toBeNull()
    act(() => { host.querySelector('.td-done button').click() })
    expect(workoutDetailSheet).toHaveBeenCalledWith(expect.objectContaining({ id: 'w2' }), expect.objectContaining({ again: expect.any(Function) }))
  })

  it('keeps "Choose a different workout" below the hero as a secondary action', () => {
    setS(); mount()
    const door = host.querySelector('.td-door button')
    expect(door.textContent).toContain('Choose a different workout')
    expect(hero().compareDocumentPosition(door) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    act(() => { door.click() })
    expect(startPickerSheet).toHaveBeenCalled(); expect(startFlow).not.toHaveBeenCalled()
  })
})

describe('Planned Today — This Week', () => {
  const tile = () => week().querySelector('.m1-week-top p').textContent
  const doneDots = () => week().querySelectorAll('.wday .td-day.done').length

  it('shows done over planned from weekTally', () => {
    setS({ week: { [WD]: ['r1'], [(WD + 1) % 7]: ['r1'], [(WD + 2) % 7]: ['r1'] } }); mount()
    expect(tile()).toBe('0 of 3 workouts this week')
    expect(doneDots()).toBe(0)
  })

  it('counts this week’s logged workouts', () => {
    setS({ week: { [WD]: ['r1'], [(WD + 1) % 7]: ['r1'] }, workouts: [finished('r1', CHEST, 30), finished('r1', CHEST, 52)] }); mount()
    expect(tile()).toBe('2 of 2 workouts this week')
    expect(doneDots()).toBe(1) // both were logged on today's date
  })

  it('with nothing planned this week shows the count alone, no denominator', () => {
    setS({ week: {}, dayPlan: { [todayISO()]: 'r1' } }); mount()
    expect(tile()).toBe('0 workouts this week')
  })
})

describe('Planned Today — the rest of Today is still there', () => {
  it('keeps the supporting modules below the command center', () => {
    setS({ workouts: [{ id: 'w', d: '2020-01-01', start: 1, end: 2, routineIds: ['r1'], routineId: 'r1', name: 'Push', entries: [] }] }); mount()
    expect(host.querySelectorAll('.td-week .week .wday')).toHaveLength(7)
    expect(host.textContent).toContain('Check in')
  })
})

describe('Planned Today — the best lift', () => {
  const day = (d, w) => ({ id: d, d, start: Date.parse(d + 'T10:00:00'), end: Date.parse(d + 'T11:00:00'), routineIds: ['r1'], routineId: 'r1', name: 'Push', entries: [{ id: '0025', sets: [{ done: true, w, r: 5 }] }] })
  const best = () => host.querySelector('.td-best')
  const push = { id: 'r1', name: 'Push', emoji: null, ex: [{ id: '0025', sets: 3, reps: 5 }] }

  it('says the weight and how far it rose, and opens that exercise’s history', () => {
    setS({ unit: 'lb', routines: [push], workouts: [day('2026-03-02', 220), day('2026-03-05', 225)] }); mount()
    expect(best().textContent).toBe('Barbell bench press best225 lb, up 5 lb')
    act(() => { best().querySelector('button').click() })
    expect(exerciseHistorySheet).toHaveBeenCalledWith('0025')
  })
  it('gives the weight alone after a lighter day', () => {
    setS({ unit: 'kg', routines: [push], workouts: [day('2026-03-02', 100), day('2026-03-05', 95)] }); mount()
    expect(best().textContent).toBe('Barbell bench press best95 kg')
  })
  it('needs two sessions', () => {
    setS({ routines: [push], workouts: [day('2026-03-02', 100)] }); mount()
    expect(best()).toBeNull()
  })
})

describe('Planned Today — a day trained in separate sessions', () => {
  const two = { routines: [mk('r1', 'Push', 2), mk('r2', 'Core', 2, QUAD)], week: { [WD]: ['r1', 'r2'] }, weekApart: { [WD]: true } }
  it('lists both, and stays planned for the next one', () => {
    setS({ ...two, workouts: [finished('r1', CHEST, 2)] }); mount()
    expect([...host.querySelectorAll('.td-session')].map(r => r.textContent)).toEqual(['PushDone', 'CoreStart'])
    expect(names()).toEqual(['Core'])
    act(() => { cta().click() })
    expect(startFlow).toHaveBeenCalledWith(['r2'])
  })
})
