// @vitest-environment happy-dom
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { useStore } from '../store/useStore.js'
import Home from './Home.jsx'

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../sheets.jsx', () => ({
  starterPlanSheet: vi.fn(), bwSheet: vi.fn(), goalSheet: vi.fn(), dayOverrideSheet: vi.fn(),
  calendarSheet: vi.fn(), startFlow: vi.fn(), bwDeltaColor: () => '', exerciseDetailSheet: vi.fn(),
}))

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

const mountWith = (showWeightCard, shown = ['bodyweight']) => {
  useStore.setState(s => ({
    S: { ...s.S, routines: [{ id: 'r', name: 'Push', emoji: null, ex: [] }], workouts: [], bodyweight: [], dayPlan: {}, week: {}, active: null, showWeightCard, layout: { home: { shown } } },
    user: null,
  }))
  act(() => root.render(<Home />))
}
const weightHeading = () => [...host.querySelectorAll('.bw-head h2')].find(el => el.textContent === 'Body weight')

// (With a routine on the books: a brand-new profile sees the welcome and no cards, see Home.rest-newuser.test.)
describe('Home body-weight card preference', () => {
  it('starts without the card', () => {
    mountWith(true, [])
    expect(weightHeading()).toBeFalsy()
  })

  it('shows the card for legacy profiles without the preference', () => {
    mountWith(undefined)
    expect(weightHeading()).toBeTruthy()
  })

  it('shows the card when enabled', () => {
    mountWith(true)
    expect(weightHeading()).toBeTruthy()
  })

  it('hides only the Home card when disabled', () => {
    mountWith(false)
    expect(weightHeading()).toBeFalsy()
  })
})