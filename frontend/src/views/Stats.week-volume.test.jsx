// @vitest-environment happy-dom
// This week's volume, a tile on Progress: it left Today when Today became one short list.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Stats from './Stats.jsx'
import { todayISO, isoOf } from '../lib/format.js'

const mocks = vi.hoisted(() => ({ S: null }))
vi.mock('../store/useStore.js', () => ({ useStore: selector => selector({ S: mocks.S }) }))
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }))
vi.mock('../sheets.jsx', () => ({
  bwSheet: () => {}, goalSheet: () => {}, calendarSheet: () => {}, workoutDetailSheet: () => {}, exerciseHistorySheet: () => {},
  WorkoutRow: () => null, bwDeltaColor: () => 'inherit',
}))
vi.mock('../components/LineChart.jsx', () => ({ default: () => null }))
vi.mock('../components/Heatmap.jsx', () => ({ default: () => null }))
vi.mock('../components/BodyMap.jsx', () => ({ default: () => null, BodyMapLegend: () => null }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const BENCH = '0025'
const session = (d, sets) => ({
  id: d, d, name: 'Push', start: Date.parse(d + 'T10:00:00Z'), end: Date.parse(d + 'T11:00:00Z'),
  entries: [{ id: BENCH, target: { sets: sets.length, reps: 5 }, sets }],
})
const work = (w, r) => ({ w, r, done: true })

let root, host
afterEach(() => { act(() => root.unmount()); host.remove() })

function mount(settings, workouts) {
  mocks.S = { unit: 'kg', body: 'male', effort: 'none', targetW: null, bodyweight: [], routines: [], exWeights: {}, ...settings, workouts }
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<Stats />))
  return [...host.querySelectorAll('.m1-stats .m1-stat')].find(x => x.querySelector('.m1-kicker').textContent === 'Volume')
}


describe('Stats: volume this week', () => {
  it('counts this week and nothing before it', () => {
    const before = new Date(); before.setDate(before.getDate() - 7)
    const tile = mount({}, [session(isoOf(before), [work(100, 5)]), session(todayISO(), [work(100, 5), work(100, 5)])])
    expect(tile.querySelector('.m1-stat-v').textContent).toBe('1,000 kg')
    expect(tile.textContent).toContain('This week')
  })

  it('says 0 in a week without training', () => {
    const before = new Date(); before.setDate(before.getDate() - 7)
    expect(mount({}, [session(isoOf(before), [work(100, 5)])]).querySelector('.m1-stat-v').textContent).toMatch(/^0/)
  })
})
