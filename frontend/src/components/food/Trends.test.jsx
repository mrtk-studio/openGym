// @vitest-environment happy-dom
// The Food section on Progress: weeks of eating beside weight and lifts.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
vi.mock('../../lib/api.js', async original => ({ ...(await original()), api: vi.fn(async () => { throw new Error('offline') }) }))
import { useStore } from '../../store/useStore.js'
import FoodTrends from './Trends.jsx'
import { food } from '../../lib/food/live.ts'
import { addFoods, setTarget } from '../../lib/food/log.ts'
import { shiftDay } from '../../lib/food/diary.ts'
import { todayISO } from '../../lib/format.js'

const today = todayISO()
const v = { kcal: 2000, protein: 160, carbs: 200, fat: 70, fibre: null, sugar: null, satFat: null, sodium: null }
function App() { const S = useStore(s => s.S); return <FoodTrends S={S} /> }
let host, root
const mount = () => act(async () => { root.render(<App />) })
const click = async text => {
  const el = [...host.querySelectorAll('button')].find(b => b.textContent === text)
  expect(el, text).toBeTruthy(); await act(async () => { el.click() })
}
const eat = (days, over = {}) => { for (let i = days; i >= 1; i--) addFoods(shiftDay(today, -i), 'lunch', [{ src: 'quick', name: '', v: { ...v, ...over } }]) }
const aim = () => setTarget(shiftDay(today, -90), { kcal: 2000, protein: 160, carbs: 200, fat: 70 })
const profile = over => useStore.setState(s => ({ S: { ...s.S, ...over } }))

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  profile({ unit: 'kg', bodyweight: [], workouts: [], routines: [], modules: undefined })
  await food.forget('guest'); await food.open()
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => { root.unmount() }); host.remove() })

describe('Food on Progress', () => {
  it('draws nothing when nothing was ever logged', async () => { await mount(); expect(host.innerHTML).toBe('') })
  it('draws nothing with Food switched off', async () => {
    eat(3); profile({ modules: { food: false } }); await mount()
    expect(host.innerHTML).toBe('')
  })
  it('shows four weeks first, with the counts', async () => {
    aim(); eat(10); await mount()
    expect(host.textContent).toContain('Protein target hit10 of 10 logged days')
    expect(host.textContent).toContain('Within calories10 of 10 logged days')
    expect(host.textContent).toContain('Average a day2,000 kcalProtein 160 g · Carbs 200 g · Fat 70 g')
    expect(host.querySelector('[aria-pressed="true"]').textContent).toBe('4W')
    expect(host.querySelector('[role="img"]').getAttribute('aria-label')).toBe('Calories per day: 10 logged days')
  })
  it('changes with the range', async () => {
    aim(); eat(10); await mount(); await click('1W')
    expect(host.textContent).toContain('7 of 7 logged days')
  })
  it('says so without a target', async () => {
    eat(3); await mount()
    expect(host.textContent).toContain('Protein target hitNo target for these days')
    expect(host.textContent).toContain('Within caloriesNo target for these days')
  })
  it('says protein is unknown rather than that there is no target', async () => {
    aim(); eat(3, { protein: null }); await mount()
    expect(host.textContent).toContain('Protein target hitProtein not known for these days')
  })
  it('shows an unknown value as a dash', async () => {
    eat(3, { carbs: null }); await mount()
    expect(host.textContent).toContain('Protein 160 g · Carbs – · Fat 70 g')
  })
  it('leaves a gap for a day not logged', async () => {
    aim(); eat(10); await mount()
    expect(host.querySelectorAll('[data-slot]')).toHaveLength(28)
    expect(host.querySelectorAll('[data-bar]')).toHaveLength(10)
  })
  it('says when no full day is in the range', async () => {
    eat(3, { kcal: 300 }); await mount()
    expect(host.textContent).toContain('No full days logged in this time')
    expect(host.textContent).not.toContain('Protein target hit')
  })
  it('counts the lifts that held', async () => {
    eat(3)
    profile({ workouts: Array.from({ length: 4 }, (_, i) => ({ d: shiftDay(today, -22 + i * 7), entries: [{ id: '0025', sets: [{ w: 60, r: 5, done: true }] }] })) })
    await mount()
    expect(host.textContent).toContain('0 up, 1 steady, 0 down')
  })
  it('puts weight and lifts beside it, and says when there is too little', async () => {
    eat(3)
    profile({ bodyweight: Array.from({ length: 28 }, (_, i) => ({ d: shiftDay(today, i - 28), w: 85 - 0.07 * i })) })
    await mount()
    expect(host.textContent).toContain('Weight, last 4 weeksDown 0.5\u00a0kg a week')
    expect(host.textContent).toContain('Lifts, last 4 weeksNot enough sessions')
    await click('1W')
    expect(host.textContent).toContain('Weight, last 3 weeks')
  })
})
