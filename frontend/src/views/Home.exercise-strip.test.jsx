// @vitest-environment happy-dom
// Today shows the session's exercises as rows with their pictures: the effective routines' own, in order, and a tap
// opens that exercise's details without starting anything.
import React, { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { useStore } from '../store/useStore.js'
import { startFlow, exerciseDetailSheet } from '../sheets.jsx'
import { EXIDX, imgSrc } from '../lib/exercises.js'
import Home from './Home.jsx'

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../sheets.jsx', () => ({
  starterPlanSheet: vi.fn(), bwSheet: vi.fn(), goalSheet: vi.fn(), dayOverrideSheet: vi.fn(),
  calendarSheet: vi.fn(), startFlow: vi.fn(), bwDeltaColor: () => '', weighInsSheet: vi.fn(), exerciseDetailSheet: vi.fn(),
}))

const BENCH = '0025', RAISE = '0334', WD = new Date().getDay()
let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  startFlow.mockClear(); exerciseDetailSheet.mockClear()
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })
const show = over => {
  useStore.setState(s => ({ user: null, S: { ...s.S, dayPlan: {}, workouts: [], active: null, queue: null, rotation: null, scheduleMode: null, weighIn: false, ...over } }))
  act(() => root.render(<Home />))
}
const tiles = () => [...host.querySelectorAll('.td-ex li button')]

it('shows every exercise of a combined day, in order, with its picture and its sets', () => {
  show({
    routines: [{ id: 'a', name: 'Push', ex: [{ id: BENCH, sets: 4, reps: 8 }] }, { id: 'b', name: 'Arms', ex: [{ id: RAISE, sets: 3, reps: 12 }] }],
    week: { [WD]: ['a', 'b'] },
  })
  expect(tiles().map(b => b.querySelector('.td-ex-s').textContent)).toEqual(['4 sets of 8', '3 sets of 12'])
  expect(tiles().map(b => b.querySelector('img').getAttribute('src'))).toEqual([imgSrc(EXIDX[BENCH]), imgSrc(EXIDX[RAISE])])
})

it('opens the exercise that was tapped, and starts nothing', () => {
  show({ routines: [{ id: 'a', name: 'Push', ex: [{ id: BENCH, sets: 4, reps: 8 }, { id: RAISE, sets: 3, reps: 12 }] }], week: { [WD]: ['a'] } })
  act(() => tiles()[1].click())
  expect(exerciseDetailSheet).toHaveBeenCalledWith(expect.objectContaining({ id: RAISE }))
  expect(startFlow).not.toHaveBeenCalled()
})

it('keeps a row for an exercise with no picture, and draws no list for an empty routine', () => {
  show({ routines: [{ id: 'a', name: 'Push', ex: [{ id: 'gone-from-catalogue', sets: 3, reps: 5 }] }], week: { [WD]: ['a'] } })
  expect(tiles()).toHaveLength(1)
  expect(tiles()[0].querySelector('.thumb-x')).not.toBeNull()
  show({ routines: [{ id: 'a', name: 'Push', ex: [] }], week: { [WD]: ['a'] } })
  expect(host.querySelector('.td-ex')).toBeNull()
})
