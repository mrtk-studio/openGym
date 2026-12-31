// @vitest-environment happy-dom
// Cards: the foot of the workout. One button, what it says at each moment, and the rest that takes
// its place. nextOpenSet decides which set it is about and every tap goes through the handlers the
// other layouts use, so these pin that it delegates, moves on by itself, and can be put right.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Workout from './Workout.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import RestTimer from '../components/RestTimer.jsx'
import { beep, vibrate } from '../lib/sound.js'
import { registerCustom } from '../lib/exercises.js'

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
  registerCustom([])
  if (root) act(() => root.unmount())
  container?.remove(); root = container = null
  useUI.getState().stopRest(); useUI.getState().stopWork()
  vi.clearAllTimers(); vi.useRealTimers()
})
const tap = el => { expect(el).toBeTruthy(); act(() => el.click()) }
const txt = sel => container.querySelector(sel)?.textContent
const all = sel => [...container.querySelectorAll(sel)]
const go = () => container.querySelector('[data-dock]')
const said = () => go()?.textContent
const panel = () => container.querySelector('.wk-panel')
const open = () => txt('.wk-panel-t')
const lines = () => all('.wk-line')
const quiet = label => all('.wk-panel .wk-quiet').find(b => b.textContent === label)
const restEl = () => container.querySelector('.wk-rest')
const skip = () => container.querySelector('.wk-rest-b.skip')
const wait = ms => act(() => { vi.advanceTimersByTime(ms) })
// A tap a person means: not the second half of a double tap.
const press = el => { wait(500); tap(el) }
const sheets = () => useUI.getState().sheets.length
const rest = () => { const t = useUI.getState().timer; return t && { left: t.left, forSet: t.forSet } }
const work = () => useUI.getState().work
const cur = () => useStore.getState().S.active.cur
const rows = (e = 0) => useStore.getState().S.active.entries[e].sets
const doneOf = (e = 0) => rows(e).map(s => (s.sides ? [s.done, s.sides.L.done, s.sides.R.done] : s.done))
const HOLD = { mode: 'time', sec: 30 }
const three = () => [entry(BENCH, [row(), row(), row()]), entry(SQUAT, [row()])]

describe('what sits at the foot', () => {
  it('a set to do: Complete set; then the rest in its place; then the button for the next set', () => {
    mount(three())
    expect(said()).toBe('Complete set')
    tap(go())
    expect(doneOf()).toEqual([true, false, false])
    expect(vi.mocked(beep).mock.calls.length).toBe(1)
    expect(go()).toBeNull()
    expect(txt('.wk-rest-t')).toBe('Rest1:30')
    expect(all('.wk-rest-b').map(b => b.textContent)).toEqual(['+30 s', 'Skip'])
    wait(91000)
    expect(restEl()).toBeNull()
    expect(said()).toBe('Complete set')
    expect(open()).toBe('Set 2')
  })
  it('+30 s adds time, Skip ends it, and the clock opens the time picker', () => {
    mount(three())
    tap(go())
    press(all('.wk-rest-b')[0])
    expect(rest().left).toBeGreaterThanOrEqual(119)
    tap(container.querySelector('.wk-rest-t'))
    expect(sheets()).toBe(1)
    press(skip())
    expect(rest()).toBeNull()
    expect(said()).toBe('Complete set')
  })
  it('a held rest says so and offers Resume', () => {
    mount(three())
    tap(go())
    act(() => useUI.getState().pauseRest())
    expect(txt('.wk-rest-t')).toMatch(/^Paused/)
    press(all('.wk-rest-b')[0])
    expect(useUI.getState().timer.paused).toBeFalsy()
  })
  it('the exercise finished with work left: Next exercise, which goes there', () => {
    mount([entry(BENCH, [row(true)]), entry(SQUAT, [row()])])
    expect(said()).toBe('Next exercise')
    tap(go())
    expect(cur()).toBe(1)
    expect(said()).toBe('Complete set')
  })
  it('it goes to the exercise that still has work, also one before this', () => {
    mount([entry(BENCH, [row()]), entry(SQUAT, [row(true)])], { cur: 1 })
    tap(go())
    expect(cur()).toBe(0)
  })
  it('everything finished: Finish workout', () => {
    mount([entry(BENCH, [row(true)]), entry(SQUAT, [row(true)])])
    expect(said()).toBe('Finish workout')
  })
  it('the closing set: no rest, and the finish prompt opens as before', () => {
    mount([entry(BENCH, [row()])])
    tap(go())
    expect(rest()).toBeNull()
    expect(sheets()).toBe(1)
    expect(said()).toBe('Finish workout')
  })
  it('a workout with no exercises has no button', () => {
    mount([])
    expect(container.querySelector('.wk-dock')).toBeNull()
  })
})

describe('Enter on a keyboard does what the button says', () => {
  const enter = () => act(() => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
  it('with a finished set open it saves the change, and logs nothing', () => {
    mount([entry(BENCH, [row(true), row(), row()])])
    tap(lines()[0])
    expect(said()).toBe('Save change')
    enter()
    expect(doneOf()).toEqual([true, false, false])
    expect(open()).toBe('Set 2')
  })
  it('with a later set open it completes that one', () => {
    mount([entry(BENCH, [row(), row(), row()])])
    tap(lines()[1])
    expect(open()).toBe('Set 3')
    enter()
    expect(doneOf()).toEqual([false, false, true])
  })
})

describe('a double tap does one thing', () => {
  it('on the right side’s check does not also tick the next set’s left', () => {
    mount([entry(BENCH, [sideRow(true, false), sideRow(false, false)], { target: perSide })])
    const check = () => all('.wk-panel [role=checkbox]').at(-1)
    const first = () => all('.wk-panel [role=checkbox]')[0]
    tap(check()); tap(first())
    expect(doneOf()).toEqual([[true, true, true], [false, false, false]])
    press(first())
    expect(doneOf()[1]).toEqual([false, true, false])
  })
  it('left then right, one after the other, are both ticked', () => {
    mount([entry(BENCH, [sideRow(false, false), sideRow(false, false)], { target: perSide })])
    tap(all('.wk-panel [role=checkbox]')[0]); tap(all('.wk-panel [role=checkbox]').at(-1))
    expect(doneOf()[0]).toEqual([true, true, true])
  })
  it('logs one set, not two, when there is no rest between them', () => {
    mount([entry(BENCH, [row(), row(), row()], { target: { mode: 'reps', reps: 8, weight: 60, restOff: true } })])
    tap(go()); tap(go())
    expect(doneOf()).toEqual([true, false, false])
    press(go())
    expect(doneOf()).toEqual([true, true, false])
  })
  it('does not skip the rest it started', () => {
    mount(three())
    tap(go()); tap(skip())
    expect(rest()).toMatchObject({ forSet: 0 })
  })
  it('on the last set of an exercise does not also go to the next one', () => {
    mount([entry(BENCH, [row()], { target: { mode: 'reps', reps: 8, weight: 60, restOff: true } }), entry(SQUAT, [row()])], { backfill: true })
    tap(go()); tap(go())
    expect(doneOf()).toEqual([true]); expect(cur()).toBe(0)
  })
  it('on the last set of the workout does not also finish it', () => {
    mount([entry(BENCH, [row()])])
    tap(go())
    act(() => useUI.setState({ sheets: [] }))
    tap(go())
    expect(sheets()).toBe(0)
    expect(useStore.getState().S.active).toBeTruthy()
  })
  it('on a finished set opens it and changes nothing in it', () => {
    mount([entry(BENCH, [row(true), row()])])
    tap(lines()[0]); tap(quiet('Mark as not done'))
    expect(doneOf()).toEqual([true, false])
    press(quiet('Mark as not done'))
    expect(doneOf()).toEqual([false, false])
  })
})

describe('changing a set that is done', () => {
  it('offers Save change, and neither stops nor restarts the rest', () => {
    mount(three())
    tap(go())
    wait(10000)
    tap(lines()[0])
    expect(open()).toBe('Set 1')
    expect(said()).toBe('Save change')
    expect(restEl()).toBeNull()
    tap(panel().querySelector('button[aria-label="Set 1: Reps: Increase"]'))
    // the tap that opened it is 0 ms old, so this one is the double tap and is dropped
    expect(rows()[0].r).toBe(8)
    press(panel().querySelector('button[aria-label="Set 1: Reps: Increase"]'))
    expect(rows()[0].r).toBe(9)
    press(go())
    expect(doneOf()).toEqual([true, false, false])
    expect(restEl()).toBeTruthy()
    expect(rest().left).toBeLessThanOrEqual(79); expect(rest().left).toBeGreaterThan(70)
    expect(open()).toBe('Set 2')
  })
  it('Mark as not done on the set that started the rest ends it, keeps the numbers and leaves it open', () => {
    mount(three())
    tap(go())
    press(lines()[0])
    press(quiet('Mark as not done'))
    expect(doneOf()).toEqual([false, false, false])
    expect(rows()[0]).toMatchObject({ w: 60, r: 8 })
    expect(rest()).toBeNull()
    expect(open()).toBe('Set 1')
    expect(said()).toBe('Complete set')
    press(go())
    expect(rest()).toMatchObject({ left: 90, forSet: 0 })
  })
  it('Mark as not done on an older set leaves the rest running', () => {
    mount(three())
    tap(go()); press(skip()); press(go())
    expect(rest()).toMatchObject({ forSet: 1 })
    press(lines()[0]); press(quiet('Mark as not done'))
    expect(doneOf()).toEqual([false, true, false])
    expect(rest()).toMatchObject({ forSet: 1 })
  })
  it('is only offered on a finished set', () => {
    mount(three())
    expect(quiet('Mark as not done')).toBeUndefined()
  })
  it('both sides of a left/right set go back together', () => {
    mount([entry(BENCH, [sideRow(true, true), sideRow(false, false)], { target: perSide })])
    tap(lines()[0]); press(quiet('Mark as not done'))
    expect(doneOf()[0]).toEqual([false, false, false])
  })
  it('a set further down can be done first; the next to do is then the skipped one', () => {
    mount(three())
    tap(lines()[1])
    expect(open()).toBe('Set 3')
    press(go())
    expect(doneOf()).toEqual([false, false, true])
    expect(open()).toBe('Set 1')
  })
})

describe('each kind of set', () => {
  it('a drop set and a rest-pause set complete as one', () => {
    mount([entry(BENCH, [row(false, { type: 'dropset', drops: [{ w: 40, r: 6 }, { w: 30, r: 6 }] }), row(false, { type: 'restpause', clusters: [{ r: 3, restSec: 15 }] }), row()])])
    expect(panel().querySelectorAll('.subrow')).toHaveLength(2)
    tap(go())
    expect(doneOf()).toEqual([true, false, false])
    press(skip())
    expect(panel().querySelectorAll('.subrow')).toHaveLength(1)
    press(go())
    expect(doneOf()).toEqual([true, true, false])
  })
  it('cardio: Complete, minutes and speed, and the same message', () => {
    mount([{ id: CARDIO, target: { mode: 'cardio', min: 20, speed: 8 }, sets: [{ min: 20, speed: 8, done: false }] }, entry(BENCH, [row()])])
    expect(said()).toBe('Complete')
    tap(panel().querySelector('button[aria-label*="Duration"][aria-label$="Increase"]'))
    expect(rows()[0].min).toBe(21)
    tap(go())
    expect(doneOf()).toEqual([true])
    expect(useUI.getState().toastMsg).toBe('Cardio logged')
  })
  it('a hold: Start set runs the timer and completes nothing; it ticks itself and the next is offered', () => {
    mount([entry(BENCH, timedRows(false, false), { target: HOLD }), entry(SQUAT, [row()])])
    expect(said()).toBe('Start set')
    tap(go())
    expect(doneOf()).toEqual([false, false])
    expect(work()).toMatchObject({ total: 30 })
    expect(rest()).toBeNull()
    expect(container.querySelector('.wk-dock')).toBeNull()   // the hold bar has the foot of the screen
    wait(31000)
    expect(doneOf()).toEqual([true, false])
    press(skip())
    expect(said()).toBe('Start set')
    expect(open()).toBe('Set 2')
  })
  it('a hold timed on your own watch can be ticked by hand', () => {
    mount([entry(BENCH, timedRows(false, false), { target: HOLD })])
    tap(quiet('Mark as done'))
    expect(doneOf()).toEqual([true, false]); expect(work()).toBeNull()
  })
  it('a timed left/right pair: left, the short switch pause, then right', () => {
    mount([entry(BENCH, pair(false, false), { target: { ...HOLD, side: true } }), entry(SQUAT, [row()])])
    expect(open()).toContain('Left')
    tap(go()); wait(31000)
    expect(doneOf()).toEqual([true, false])
    expect(txt('.wk-rest-t')).toMatch(/^Switch sides/)
    press(skip())
    expect(open()).toContain('Right')
    expect(said()).toBe('Start set')
  })
  it('left/right: Complete left, then Complete right, never both in one tap', () => {
    mount([entry(BENCH, [sideRow(false, false), sideRow(false, false)], { target: perSide })])
    expect(said()).toBe('Complete left')
    tap(go()); tap(go())
    expect(doneOf()[0]).toEqual([false, true, false])
    expect(said()).toBe('Complete right')
    press(go())
    expect(doneOf()[0]).toEqual([true, true, true])
    press(skip())
    expect(said()).toBe('Complete left')
    expect(open()).toBe('Set 2')
  })
  it('a superset has one open set, and it alternates', () => {
    mount([entry(BENCH, [row(), row()], { sg: 's' }), entry(SQUAT, [row(), row()], { sg: 's' })])
    expect(all('.wk-panel')).toHaveLength(1)
    tap(go())
    expect(cur()).toBe(1)
    expect(all('.wk-panel')).toHaveLength(1)
    expect(panel().closest('[data-exidx]').dataset.exidx).toBe('1')
  })
})

describe('past workouts', () => {
  it('logging one: no rest and no hold to start, sets are completed one by one', () => {
    mount([entry(BENCH, timedRows(false, false), { target: HOLD })], { backfill: true })
    expect(said()).toBe('Complete set')
    tap(go())
    expect(doneOf()).toEqual([true, false]); expect(rest()).toBeNull(); expect(work()).toBeNull()
  })
  it('correcting a saved one keeps the rows with their checks, and no button', () => {
    mount([entry(BENCH, [row(), row()])], { editingWorkoutId: 'saved' })
    expect(container.querySelector('.wk-dock')).toBeNull()
    expect(all('.setrow')).toHaveLength(2)
    tap(all('[role="checkbox"]')[0])
    expect(doneOf()).toEqual([true, false]); expect(rest()).toBeNull()
  })
})

describe('focus and what is said aloud', () => {
  it('after Complete, Skip and Save change focus is on the open set', () => {
    mount(three())
    tap(go()); expect(document.activeElement).toBe(panel())
    press(skip()); expect(document.activeElement).toBe(panel())
    press(lines()[0]); expect(document.activeElement).toBe(panel())
    press(go()); expect(document.activeElement).toBe(panel()); expect(open()).toBe('Set 2')
  })
  it('after the last set of an exercise it is on the exercise name, and Next exercise goes to its open set', () => {
    mount([entry(BENCH, [row()]), entry(SQUAT, [row()])], { backfill: true })
    tap(go()); expect(document.activeElement).toBe(container.querySelector('.xb-name'))
    press(go()); expect(document.activeElement).toBe(panel())
  })
  it('brings the open set into view, also after a superset has moved on to its other exercise', () => {
    mount([entry(BENCH, [row(), row()], { sg: 's' }), entry(SQUAT, [row(), row(), row()], { sg: 's' })])
    tap(go())
    expect(cur()).toBe(1)
    const seen = []
    const was = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function () { seen.push(this) }
    try { press(all('[data-exidx="1"] .wk-line').at(-1)) } finally { Element.prototype.scrollIntoView = was }
    expect(open()).toBe('Set 3')
    expect(seen).toEqual([panel()])
  })
  it('Ready is announced when the rest has run out, and only then', () => {
    mount(three())
    const status = () => txt('.wk-dock [role="status"]')
    expect(status()).toBe('')
    tap(go()); expect(status()).toBe('')
    wait(91000)
    expect(status()).toBe('Ready')
  })
})

describe('the timer bar elsewhere', () => {
  const bar = () => container.querySelector('#timer')
  function mountWithBar(active) {
    const S = clone(DEF); S.active = { id: 't', d: '2026-09-23', start: Date.now(), name: 'Test', cur: 0, entries: three(), ...active }
    useStore.setState({ S, user: null })
    container = document.createElement('div'); document.body.appendChild(container)
    root = createRoot(container)
    act(() => root.render(<MemoryRouter><Workout /><RestTimer /></MemoryRouter>))
  }
  it('Cards: one clock on screen, not two; a hold still has its bar', () => {
    mountWithBar({ entries: [entry(BENCH, timedRows(false, false), { target: HOLD }), entry(SQUAT, [row()])] })
    tap(go())
    expect(bar()).toBeTruthy()
    wait(31000)
    expect(bar()).toBeNull(); expect(restEl()).toBeTruthy()
  })
  it('leaving the workout gives the rest back to the bar', () => {
    mountWithBar()
    tap(go())
    expect(bar()).toBeNull()
    act(() => root.render(<MemoryRouter><RestTimer /></MemoryRouter>))
    expect(bar()).toBeTruthy()
  })
  for (const view of ['list', 'compact', 'focus']) {
    it(view + ' has the bar and no button at the foot', () => {
      mountWithBar({ workoutView: view })
      expect(container.querySelector('.wk-dock')).toBeNull()
      expect(container.querySelector('.wk-panel')).toBeNull()
      act(() => useUI.getState().startRest(60, 0, { forSet: 0 }))
      expect(bar()).toBeTruthy()
    })
  }
})

describe('the media strip', () => {
  it('has a pause button on the picture, and the picture opens the details, without touching the session', () => {
    mount([entry(BENCH, [row()])])
    const pp = () => container.querySelector('.m1-media .exmedia-pp')
    const before = JSON.stringify(useStore.getState().S)
    expect(pp().getAttribute('aria-label')).toBe('Pause')
    tap(pp())
    expect(pp().getAttribute('aria-label')).toBe('Play')
    expect(container.querySelector('.m1-media .exmedia-open').getAttribute('aria-label')).toMatch(/^Details: /)
    expect(container.querySelector('.m1-media .giftoggle')).toBeNull()
    expect(JSON.stringify(useStore.getState().S)).toBe(before)
  })
  it('an exercise with no media has no strip and no toggle', () => {
    const ex = { id: 'c-1', n: 'Cable thing', custom: true, bp: 'chest', eq: 'cable', tg: 'pectorals' }
    registerCustom([ex])
    mount([entry('c-1', [row()])], {}, { customEx: [ex] })
    expect(container.textContent).toContain('Cable thing')
    expect(container.querySelector('.m1-media')).toBeNull()
    expect(container.querySelector('.giftoggle')).toBeNull()
  })
  it('the Animations setting still decides: Small is the thumbnail, Off is nothing', () => {
    mount([entry(BENCH, [row()])], {}, { gifSize: 'mini' })
    expect(container.querySelector('.m1-media')).toBeNull()
    act(() => root.unmount()); container.remove()
    mount([entry(BENCH, [row()])], {}, { gifSize: 'off' })
    expect(container.querySelector('.m1-media')).toBeNull()
    expect(container.querySelector('.exmedia')).toBeNull()
  })
})
