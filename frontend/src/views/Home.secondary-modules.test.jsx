// @vitest-environment happy-dom
// What sits under the command center (M1 Phase 6.5): quiet rows, reduced per state.
// Behaviour is unchanged — only what shows where.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { useStore } from '../store/useStore.js'
import { bwSheet, goalSheet, weighInsSheet } from '../sheets.jsx'
import Home from './Home.jsx'

const nav = vi.fn()
vi.mock('react-router-dom', () => ({ useNavigate: () => nav }))
vi.mock('../sheets.jsx', () => ({
  starterPlanSheet: vi.fn(), bwSheet: vi.fn(), goalSheet: vi.fn(), dayOverrideSheet: vi.fn(),
  calendarSheet: vi.fn(), startFlow: vi.fn(), bwDeltaColor: () => '', weighInsSheet: vi.fn(), exerciseDetailSheet: vi.fn(),
}))

const WD = new Date().getDay()
const routines = [{ id: 'r1', name: 'Push', emoji: null, ex: [{ id: '1029', sets: 3, reps: 8 }] }]

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  nav.mockClear(); bwSheet.mockClear(); goalSheet.mockClear(); weighInsSheet.mockClear()
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

const setS = (over = {}) => useStore.setState(s => ({
  S: { ...s.S, routines, week: { [WD]: ['r1'] }, dayPlan: {}, workouts: [], bodyweight: [], active: null, queue: null, rotation: null, scheduleMode: null, weighIn: false, layout: { home: { shown: ['bodyweight'] } }, ...over },
  user: null,
}))
const mount = () => act(() => root.render(<Home />))
const button = s => [...host.querySelectorAll('button')].find(b => b.textContent.includes(s))

describe('Today — the supporting group', () => {
  it('is rows, not a stack of cards', () => {
    setS(); mount()
    expect(host.querySelectorAll('.today-secondary .card')).toHaveLength(0)
    expect(host.querySelectorAll('.today-secondary .td-row').length).toBeGreaterThan(0)
  })

  it('body weight is a compact row without the chart, and keeps Log, Goal and All weigh-ins', () => {
    setS({ weighIn: undefined, bodyweight: [{ d: '2026-03-01', w: 80, t: 1 }, { d: '2026-03-08', w: 79.4, t: 2 }], targetW: 75 }); mount()
    expect(host.querySelector('.m1-bw-val').textContent).toContain('79.4')
    expect(host.querySelector('.chart, svg.linechart, .m1-bw svg[role="img"]')).toBeNull()
    act(() => { button('Log').click() }); expect(bwSheet).toHaveBeenCalled()
    act(() => { button('75').click() }); expect(goalSheet).toHaveBeenCalled()
    act(() => { button('All weigh-ins').click() }); expect(weighInsSheet).toHaveBeenCalled()
  })

  it('body weight with no weigh-ins is a one-line prompt, and the preference still hides it', () => {
    setS({ weighIn: false }); mount()
    expect(host.querySelector('.m1-bw').textContent).toContain('No weigh-ins yet')
    setS({ showWeightCard: false }); mount()
    expect(host.querySelector('.m1-bw')).toBeNull()
  })
})

describe('Today — the gym check-in row', () => {
  it('is a single compact row that still goes to /checkin', () => {
    setS(); mount()
    const row = host.querySelector('.td-checkin button')
    expect(row.textContent).toContain('At the gym')
    act(() => { row.click() })
    expect(nav).toHaveBeenCalledWith('/checkin')
  })
})

describe('Today — what moved to Progress', () => {
  it('no streak tile, no volume, no time since trained', () => {
    setS({ workouts: [{ id: 'w', d: '2020-01-01', start: 1, end: 2, routineIds: ['r1'], routineId: 'r1', name: 'Push', entries: [] }] }); mount()
    expect(host.textContent).not.toMatch(/Week streak|Volume|since trained|workouts? total/)
  })
})
