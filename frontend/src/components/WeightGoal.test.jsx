// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { shiftDay } from '../lib/food/diary.ts'
import { food } from '../lib/food/live.ts'
import { saveSetup } from '../lib/food/log.ts'
import { todayISO } from '../lib/format.js'
import { goalSheet } from '../sheets.jsx'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import WeightGoal, { WeightNext } from './WeightGoal.jsx'

const today = todayISO()
const line = (days, from, to) => Array.from({ length: days }, (_, i) => ({ d: shiftDay(today, i - days), w: Math.round((from + (to - from) * i / (days - 1)) * 10) / 10 }))
useStore.setState({ user: null })
const S = () => useStore.getState().S
let host, root
const mount = node => act(async () => { root.render(node) })
const btn = text => [...host.querySelectorAll('button')].find(b => b.textContent.trim().startsWith(text))
const click = el => act(async () => { el.click() })
const set = over => useStore.setState(s => ({ S: { ...s.S, unit: 'lb', targetW: 175, rateGoal: null, weightStart: null, weightGoals: {}, birthYear: 1990, bodyweight: line(60, 190, 181), ...over } }))
const type = (el, value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
})

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ sheets: [] })
  await food.forget('guest'); await food.open()
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

describe('the way to a goal weight', () => {
  it('asks once where a goal from before started, then shows the steps', async () => {
    set()
    await mount(<><WeightNext weight={181} /><WeightGoal /></>)
    expect(host.textContent).toContain('See your steps to 175 lb')
    expect(host.querySelector('input').value).toBe('189.8')
    await type(host.querySelector('input'), '192'); await click(btn('Save'))
    expect(S().weightStart).toEqual({ d: shiftDay(today, -58), w: 192 })
    expect(host.textContent).toMatch(/of 17 lb lost/)
    expect([...host.querySelectorAll('.wg-steps b')].map(b => b.textContent)).toEqual(['185 lb', '180 lb', '175 lb'])
    expect(host.querySelector('.wg-steps .done').textContent).toMatch(/Reached \d/)
    expect(host.querySelector('.wg-steps .next').textContent).toMatch(/Next step, around/)
    expect(host.textContent).toMatch(/Next: 180 lb, 1\.\d to go/)
    await click(btn('All 4 steps'))
    expect(host.querySelectorAll('.wg-steps li')).toHaveLength(4)
  })
  it('offers to hold at the goal, and keeps the goal as a past one', async () => {
    set({ targetW: 183, weightStart: { d: shiftDay(today, -60), w: 190 } })
    await mount(<><WeightNext weight={181} /><WeightGoal /></>)
    expect(host.textContent).toContain('Goal reached: 183 lb')
    await click(btn('Hold this weight'))
    expect(host.textContent).toContain('Holding around 183 lb')
    expect(S().rateGoal.dir).toBe('hold')
    await click(btn('Past goals'))
    expect(host.querySelector('.wg-past li').textContent).toContain('From 190 to 183 lb')
  })
  it('names a new step for a few days', async () => {
    set({ bodyweight: line(60, 190, 184.7), weightStart: { d: shiftDay(today, -60), w: 190 } })
    await mount(<WeightNext weight={184.7} />)
    expect(host.textContent).toBe('185 lb reached. Next: 180 lb')
  })
  it('keeps to the plain line under 18, pregnant or breastfeeding', async () => {
    set({ weightStart: { d: shiftDay(today, -60), w: 190 } })
    saveSetup({ expecting: true })
    await mount(<><WeightNext weight={181} /><WeightGoal /></>)
    expect(host.textContent).toBe('6 lb to lose')
    await act(async () => { saveSetup({ expecting: false }); set({ birthYear: Number(today.slice(0, 4)) - 16, weightStart: { d: shiftDay(today, -60), w: 190 } }) })
    expect(host.textContent).toBe('6 lb to lose')
  })
  it('says before saving when a goal turns the weekly range around', async () => {
    set({ rateGoal: { dir: 'lose', by: '%', lo: 0.5, hi: 1 } })
    goalSheet()
    const sheet = useUI.getState().sheets.at(-1)
    await mount(sheet.render(() => {}))
    expect(host.textContent).not.toContain('Your weekly range')
    await type(host.querySelector('.bw-read input'), '195')
    expect(host.textContent).toContain('Your weekly range changes to gaining 0.2 to 0.3 lb a week')
  })
})
