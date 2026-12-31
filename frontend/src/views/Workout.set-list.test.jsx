// @vitest-environment happy-dom
// Cards: a workout as a list of sets, one open with its controls, in a quiet frame (header, what
// comes next, the ending). What the sets hold is the one workout model; these pin what is shown.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Workout from './Workout.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'

vi.mock('../lib/sound.js', () => ({ beep: vi.fn(), chime: vi.fn(), vibrate: vi.fn(), alertBuzz: vi.fn(), unlock: vi.fn(), prepareAudio: vi.fn() }))
vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})), appBase: () => '/' }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = v => JSON.parse(JSON.stringify(v))
const BENCH = '1029', SQUAT = '1001', CARDIO = '1160'
const row = (done = false, extra = {}) => ({ w: 60, r: 8, done, ...extra })
const entry = (id, sets, extra = {}) => ({ id, target: { mode: 'reps', reps: 8, weight: 60 }, sets, ...extra })
const sideRow = (l, r) => ({ w: 0, r: 0, done: l && r, sides: { L: { w: 15, r: 8, done: l }, R: { w: 15, r: 8, done: r } } })
const perSide = { mode: 'reps', reps: 8, weight: 15, side: true }
const timedRows = (...done) => done.map(d => ({ sec: 30, w: 0, done: d }))
const pair = (...done) => done.map((d, i) => ({ sec: 30, w: 0, side: i % 2 ? 'R' : 'L', done: d }))


let root, container
function mount(entries, activeExtra = {}, sExtra = {}) {
  const S = clone(DEF); S.sound = true; S.restSec = 90; Object.assign(S, sExtra)
  S.active = { id: 't', d: '2026-09-23', start: Date.now(), routineId: null, name: 'Test', bw: null, cur: 0, entries, ...activeExtra }
  useStore.setState({ S, user: null })
  container = document.createElement('div'); document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<MemoryRouter><Workout /></MemoryRouter>))
}
beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null }) })
afterEach(() => {
  if (root) act(() => root.unmount())
  container?.remove(); root = container = null
  useUI.getState().stopRest(); useUI.getState().stopWork()
  vi.clearAllTimers(); vi.useRealTimers()
})
const tap = el => { expect(el).toBeTruthy(); act(() => el.click()) }
const txt = sel => container.querySelector(sel)?.textContent
const all = sel => [...container.querySelectorAll(sel)]
const past = (id, sets, target = { mode: 'reps' }) => [{ id: 'w1', d: '2026-09-16', start: Date.parse('2026-09-16T18:00:00'), entries: [{ id, target, sets }] }]
const ASSISTED = '0015', PULLUP = '3293'
const wait = ms => act(() => { vi.advanceTimersByTime(ms) })
const press = el => { wait(500); tap(el) }
const lines = () => all('.wk-line')
const said = () => lines().map(l => l.getAttribute('aria-label'))
const panel = () => container.querySelector('.wk-panel')
const open = () => txt('.wk-panel-t')
const input = name => panel().querySelector(`input[aria-label="${name}"]`)
const type = (el, value) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
})
const A = () => useStore.getState().S.active
const rows = (e = 0) => A().entries[e].sets
const sheets = () => useUI.getState().sheets
const update = fn => act(() => useStore.getState().update(fn))

describe('the list of sets', () => {
  it('a finished set and one to come are lines, the next to do is open', () => {
    mount([entry(BENCH, [row(true), row(), row()])])
    expect(said()).toEqual(['Set 1, 60 kg × 8, done', 'Set 3, 60 kg × 8'])
    expect(lines().map(l => l.classList.contains('done'))).toEqual([true, false])
    expect(all('.wk-panel')).toHaveLength(1)
    expect(open()).toBe('Set 2')
    expect(input('Set 2: Weight (kg)').value).toBe('60'); expect(input('Set 2: Reps').value).toBe('8')
  })
  it('a tap on a finished set opens it with its numbers, and a change goes into that set', () => {
    mount([entry(BENCH, [row(true, { w: 55 }), row(), row()])])
    tap(lines()[0])
    expect(open()).toBe('Set 1'); expect(input('Set 1: Weight (kg)').value).toBe('55')
    press(panel().querySelector('button[aria-label="Set 1: Reps: Increase"]'))
    expect(rows().map(s => s.r)).toEqual([9, 8, 8])
    expect(rows()[0].done).toBe(true)
  })
  it('a set to come can be changed ahead', () => {
    mount([entry(BENCH, [row(), row(), row()])])
    tap(lines()[1])
    expect(open()).toBe('Set 3')
    press(panel().querySelector('button[aria-label="Set 3: Weight (kg): Increase"]'))
    expect(rows()[2].w).toBeGreaterThan(60); expect(rows()[2].done).toBe(false)
  })
  it('72.5 can be typed', () => {
    mount([entry(BENCH, [row()])])
    type(input('Set 1: Weight (kg)'), '72.5')
    expect(rows()[0].w).toBe(72.5)
  })
  it('with the minus and plus switched off the number can still be typed', () => {
    mount([entry(BENCH, [row()])], {}, { wc: { steppers: false } })
    expect(panel().querySelector('.stp button')).toBeNull()
    type(input('Set 1: Reps'), '10')
    expect(rows()[0].r).toBe(10)
  })
  it('the set’s menu still offers copy, note and remove', () => {
    mount([entry(BENCH, [row(), row()])])
    tap(panel().querySelector('.wk-panel-m'))
    const host = document.createElement('div'); document.body.appendChild(host)
    const r = createRoot(host)
    act(() => r.render(sheets().at(-1).render(() => {})))
    for (const l of ['Copy this set', 'Note', 'Remove this set', 'Drop set']) expect(host.textContent, l).toContain(l)
    act(() => r.unmount()); host.remove()
  })
  it('warm-ups are titled as such and are not counted', () => {
    mount([entry(BENCH, [row(false, { phase: 'warmup', w: 20 }), row(), row()])])
    expect(open()).toBe('Warm-up')
    expect(all('.wk-line-t').map(n => n.textContent)).toEqual(['Set 1', 'Set 2'])
  })
  it('bodyweight, assistance and left/right sets say what they are', () => {
    mount([entry(PULLUP, [row(true, { w: 0 }), row(false, { w: 0 })], { target: { mode: 'reps', reps: 8, weight: 0 } })])
    expect(txt('.wk-line-v')).toBe('8 reps')
    act(() => root.unmount()); container.remove()
    mount([entry(ASSISTED, [row(false, { w: 20 })], { target: { mode: 'reps', reps: 8, weight: 20 } })])
    expect(txt('.wk-unit')).toBe('Assistance (kg)')
    act(() => root.unmount()); container.remove()
    mount([entry(BENCH, [sideRow(true, false), sideRow(false, false)], { target: perSide })])
    press(panel().querySelectorAll('.side-rows input[aria-label*="Reps"] ~ button, .side-rows button[aria-label*="Reps"][aria-label$="Increase"]')[1])
    expect([rows()[0].sides.L.r, rows()[0].sides.R.r]).toEqual([8, 9])
  })
  it('effort is one quiet button that opens the picker, and shows what was logged', () => {
    mount([entry(BENCH, [row(false, { rir: 2 }), row()])], {}, { effort: 'rir' })
    const eff = all('.wk-panel .wk-quiet')[0]
    expect(eff.textContent).toBe('RIR 2')
    tap(eff)
    expect(sheets()).toHaveLength(1)
    act(() => root.unmount()); container.remove(); useUI.setState({ sheets: [] })
    mount([entry(BENCH, [row()])])
    expect(all('.wk-panel .wk-quiet')).toHaveLength(0)
    act(() => root.unmount()); container.remove()
    mount([entry(BENCH, [row()])], {}, { effort: 'rpe' })
    expect(all('.wk-panel .wk-quiet')[0].textContent).toBe('How hard it felt')
  })
})

describe('an open set is never another set', () => {
  const pickSecond = () => { mount([entry(BENCH, [row(true, { w: 50 }), row(true, { w: 55 }), row(), row()]), entry(SQUAT, [row()])]); tap(lines()[1]); expect(open()).toBe('Set 2') }
  it('removing a set above closes it', () => {
    pickSecond()
    update(s => { s.active.entries[0].sets.splice(0, 1) })
    expect(open()).toBe('Set 2'); expect(input('Set 2: Weight (kg)').value).toBe('60')   // the next to do
  })
  it('adding a set closes it', () => {
    pickSecond()
    tap(all('.wk-add').at(-1))
    expect(rows()).toHaveLength(5)
    expect(open()).toBe('Set 3')
  })
  it('going to another exercise and back closes it', () => {
    pickSecond()
    tap(container.querySelector('.wk-next'))
    expect(open()).toBe('Set 1')
    update(s => { s.active.cur = 0 })
    expect(open()).toBe('Set 3')
  })
})

describe('last time, beside the open set', () => {
  const past = (sets, target = { mode: 'reps' }, id = BENCH) => ({ workouts: [{ id: 'w1', d: '2026-09-16', start: Date.parse('2026-09-16T18:00:00'), entries: [{ id, target, sets }] }] })
  it('is the same set of that session', () => {
    mount([entry(BENCH, [row(true), row(), row()])], {}, past([{ w: 50, r: 8, done: true }, { w: 52.5, r: 6, done: true }]))
    expect(txt('.wk-ref')).toBe('Last time 52.5×6')
    tap(lines()[0])
    expect(txt('.wk-ref')).toBe('Last time 50×8')
  })
  it('is not there without history, nor for a set that session did not have', () => {
    mount([entry(BENCH, [row()])])
    expect(container.querySelector('.wk-ref')).toBeNull()
    act(() => root.unmount()); container.remove()
    mount([entry(BENCH, [row(true), row()])], {}, past([{ w: 50, r: 8, done: true }]))
    expect(container.querySelector('.wk-ref')).toBeNull()
  })
  it('a tap switches to the best set, for every exercise', () => {
    mount([entry(BENCH, [row()])], {}, past([{ w: 100, r: 5, done: true }]))
    tap(container.querySelector('.wk-ref'))
    expect(useStore.getState().S.logRef).toBe('best')
    expect(txt('.wk-ref')).toMatch(/^Best set/)
  })
})

describe('the header', () => {
  const back = () => container.querySelector('.whdr-bar .iconbtn')
  const at = () => container.querySelector('.whdr-at')
  const chips = () => all('.wchip')
  const long = () => [entry(BENCH, [row()]), entry(SQUAT, [row()]), entry('1013', [row()])]
  it('says which exercise and how long, with no bar, volume or set count', () => {
    mount(long())
    expect(back().getAttribute('aria-label')).toBe('Back to Today')
    expect(at().textContent).toBe('Exercise 1 of 3')
    expect(txt('.whdr-mid .sub')).toMatch(/^\d+:\d{2}$/)
    expect(container.querySelector('.wprog')).toBeNull()
    expect(container.querySelector('[data-session-volume]')).toBeNull()
  })
  it('a tap on it shows every exercise, any of them is a tap away, and a tap again hides them', () => {
    mount(long())
    expect(chips()).toHaveLength(0)
    tap(at())
    expect(at().getAttribute('aria-expanded')).toBe('true')
    expect(chips()).toHaveLength(3)
    tap(chips()[2])
    expect(A().cur).toBe(2); expect(at().textContent).toBe('Exercise 3 of 3')
    tap(at()); expect(chips()).toHaveLength(0)
  })
  it('the menu is titled with the workout’s name', () => {
    mount(long(), { name: 'Push day' })
    tap(container.querySelector('button[aria-label="Workout options"]'))
    const host = document.createElement('div'); document.body.appendChild(host)
    const r = createRoot(host)
    act(() => r.render(sheets().at(-1).render(() => {})))
    expect(host.textContent).toContain('Push day')
    act(() => r.unmount()); host.remove()
  })
  it('a paused workout, a past one and the gym still say so', () => {
    mount(long(), { backfill: true })
    expect(container.textContent).toContain('Logging a past workout, so no rest timers.')
    act(() => root.unmount()); container.remove()
    mount(long(), { pausedAt: Date.now() })
    expect(container.textContent).toContain('Workout paused')
  })
  it('List keeps its own: the name, the bar and the volume', () => {
    mount(long(), { workoutView: 'list', name: 'Push day' })
    expect(txt('.whdr-title')).toBe('Push day')
    expect(container.querySelector('.wprog')).toBeTruthy()
    expect(container.querySelector('[data-session-volume]')).toBeTruthy()
    expect(at()).toBeNull()
  })
})

describe('what comes next, and the ending', () => {
  const next = () => container.querySelector('.wk-next')
  const early = () => all('button').find(b => b.textContent.trim() === 'Finish workout early')
  it('names the next exercise with its picture and goes there; the last one has no row', () => {
    mount([entry(BENCH, [row()]), entry('0025', [row()])])
    expect(next().textContent).toMatch(/^Next: ./)
    expect([...next().querySelectorAll('img')].map(i => i.getAttribute('src'))).toEqual([expect.stringContaining('0025')])
    tap(next())
    expect(A().cur).toBe(1); expect(next()).toBeNull()
  })
  it('names both exercises of a superset', () => {
    mount([entry(BENCH, [row()]), entry(SQUAT, [row()], { sg: 's' }), entry('1013', [row()], { sg: 's' })])
    expect(next().textContent).toContain(' + ')
    expect(next().querySelectorAll('.thumb')).toHaveLength(2)
  })
  it('follows the order after a reorder', () => {
    mount([entry(BENCH, [row()]), entry(SQUAT, [row()]), entry('1013', [row()])])
    const was = next().textContent
    update(s => { s.active.entries.splice(1, 0, s.active.entries.pop()) })
    expect(next().textContent).not.toBe(was)
  })
  it('Finish with sets left asks first and still offers Discard', () => {
    mount([entry(BENCH, [row(true), row()])])
    for (const b of [early(), container.querySelector('.whdr-finish')]) {
      useUI.setState({ sheets: [] })
      tap(b)
      expect(sheets()).toHaveLength(1)
      const host = document.createElement('div'); document.body.appendChild(host)
      const r = createRoot(host)
      act(() => r.render(sheets()[0].render(() => {})))
      expect(host.textContent).toMatch(/Discard/)
      act(() => r.unmount()); host.remove()
    }
    expect(A()).toBeTruthy()
  })
  it('with every set done there is no "early": the button at the foot finishes', () => {
    mount([entry(BENCH, [row(true)])])
    expect(early()).toBeUndefined()
    expect(txt('[data-dock]')).toBe('Finish workout')
  })
})

describe('other views keep their own markup', () => {
  for (const [what, extra] of [['list', { workoutView: 'list' }], ['compact', { workoutView: 'compact' }], ['focus', { workoutView: 'focus' }], ['a saved workout being corrected', { editingWorkoutId: 'saved' }]]) {
    it(what + ' has none of the set list', () => {
      mount([entry(BENCH, [row(), row()]), entry(SQUAT, [row()])], extra)
      for (const sel of ['.wk-panel', '.wk-line', '.wk-next', '.whdr-at', '.wk-dock']) expect(container.querySelector(sel), sel).toBeNull()
    })
  }
})
