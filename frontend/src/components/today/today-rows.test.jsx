// @vitest-environment happy-dom
// The flat rows Today is made of: a title, the week, the exercises and one fact per line.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ExerciseRows, { setsText } from './ExerciseRows.jsx'
import TodayRow from './TodayRow.jsx'
import TodayTitle from './TodayTitle.jsx'
import WeekTile from './WeekTile.jsx'
import { finishedDay } from '../../lib/today-finished.ts'
import { setLang } from '../../lib/i18n.js'

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(async () => { act(() => root.unmount()); host.remove(); await setLang('en') })
const show = (el) => act(() => { root.render(el) })
const all = (sel) => [...host.querySelectorAll(sel)]
const button = (name) => all('button').find(b => (b.getAttribute('aria-label') || b.textContent) === name)
const IDS = ['0025', '0334', '0001', '0002', '0003', '0006', '0007']
const some = (n) => IDS.slice(0, n).map(id => ({ id, sets: 4, reps: 8 }))

describe('setsText', () => {
  it('says plain sets and reps in words', () => {
    expect(setsText({ id: '0025', sets: 4, reps: 8 })).toBe('4 sets of 8')
    expect(setsText({ id: '0025', sets: 1, reps: 5 })).toBe('1 set of 5')
    expect(setsText({ id: '0025', sets: 3, repsMin: 8, reps: 12 })).toBe('3 sets of 8–12')
    expect(setsText({ id: '0025', sets: 3, setsMax: 5, reps: 8 })).toBe('3–5 sets of 8')
  })
  it('keeps the short form for times', () => {
    expect(setsText({ id: '0025', mode: 'time', sets: 3, sec: 45 })).toContain('3 × 0:45')
  })
  it('speaks French', async () => {
    await setLang('fr')
    expect(setsText({ id: '0025', sets: 4, reps: 8 })).toBe('4 séries de 8')
  })
})

describe('ExerciseRows', () => {
  it('shows the first four, then all of them, and moves on to the fifth', () => {
    show(<ExerciseRows exercises={some(7)} onOpen={() => {}} />)
    expect(all('li')).toHaveLength(4)
    act(() => button('Show all 7 exercises').click())
    expect(all('li')).toHaveLength(7)
    expect(document.activeElement).toBe(all('li button')[4])
    expect(button('Show all 7 exercises')).toBeUndefined()
  })
  it('hides nothing for one more row', () => {
    show(<ExerciseRows exercises={some(5)} onOpen={() => {}} />)
    expect(all('li')).toHaveLength(5)
    expect(button('Show all 5 exercises')).toBeUndefined()
  })
  it('never hides the exercise you are on', () => {
    show(<ExerciseRows exercises={some(7)} current={5} onOpen={() => {}} />)
    expect(all('li')).toHaveLength(7)
    expect(host.querySelector('[aria-current="step"]').textContent).toContain('Now')
    expect(all('li').indexOf(host.querySelector('[aria-current="step"]'))).toBe(5)
  })
  it('opens the exercise that was tapped', () => {
    const onOpen = vi.fn()
    show(<ExerciseRows exercises={some(2)} onOpen={onOpen} />)
    act(() => all('li button')[1].click())
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: '0334' }))
  })
  it('is nothing without exercises', () => {
    show(<ExerciseRows exercises={[]} onOpen={() => {}} />)
    expect(host.innerHTML).toBe('')
  })
})

describe('TodayTitle', () => {
  it('says what is done', () => {
    show(<TodayTitle names={['Push']} done />)
    expect(host.querySelector('h1').textContent).toBe('Push, done')
  })
  it('gives each of two long names its own line', () => {
    show(<TodayTitle names={['Upper body strength', 'Conditioning']} detail="Chest" />)
    expect(all('h1 span').map(x => x.textContent)).toEqual(['Upper body strength', '+ Conditioning'])
    show(<TodayTitle names={['Push', 'Arms']} />)
    expect(host.querySelector('h1').textContent).toBe('Push + Arms')
  })
})

describe('TodayRow', () => {
  it('is a button only when there is somewhere to go', () => {
    show(<TodayRow label="Sets" value="12" />)
    expect(all('button')).toHaveLength(0)
    const onClick = vi.fn()
    show(<TodayRow label="Sets" value="12" onClick={onClick} />)
    act(() => all('button')[0].click())
    expect(onClick).toHaveBeenCalledOnce()
  })
})

describe('finishedDay', () => {
  const w = (over = {}) => ({ id: 'w', d: '2026-03-02', name: 'Push', start: 0, end: 52 * 60000, entries: [{ id: '0025', sets: [{ w: 60, r: 8, done: true }, { w: 60, r: 8 }] }], ...over })
  it('counts what was done', () => {
    expect(finishedDay(w({ start: 1000, end: 1000 + 52 * 60000 }))).toEqual({ name: 'Push', minutes: 52, sets: 1 })
  })
  it('gives no minutes when none were kept', () => {
    expect(finishedDay(w({ end: undefined })).minutes).toBeNull()
    expect(finishedDay(w({ name: '' })).name).toBe('Workout')
  })
})

describe('the week, flat', () => {
  const day = (n, state = '', today = false) => ({ key: `2026-03-0${n}`, letter: 'M', label: `Day ${n}`, today, state })
  const days = [day(2, 'done'), day(3), day(4, 'done', true), day(5, 'plan'), day(6), day(7), day(8)]
  const week = (over = {}) => <WeekTile flat done={2} planned={3} range={null} days={days} onDay={() => {}} onPrev={() => {}} onNext={() => {}} note={null} {...over} />
  it('shows the dates, and a check on a trained day', () => {
    show(week())
    expect(all('.wday .td-day').map(x => x.textContent)).toEqual(['', '3', '', '5', '6', '7', '8'])
    expect(all('.wday')[2].className).toContain('today')
    expect(all('.wday')[2].getAttribute('aria-current')).toBe('date')
    expect(all('.wday')[2].querySelector('.td-day.done .icn')).not.toBeNull()
    expect(host.textContent).toContain('2 of 3 workouts this week')
  })
  it('opens a day, and browses', () => {
    const onDay = vi.fn(), onPrev = vi.fn()
    show(week({ onDay, onPrev }))
    act(() => all('.wday')[3].click()); act(() => button('Previous week').click())
    expect(onDay).toHaveBeenCalledWith('2026-03-05'); expect(onPrev).toHaveBeenCalledOnce()
  })
  it('gives way to a queue', () => {
    show(week({ children: <b>queue</b> }))
    expect(all('.wday')).toHaveLength(0); expect(host.textContent).toContain('queue')
  })
})
