// @vitest-environment happy-dom
// The Coach tab as someone uses it: the week, one suggestion, a yes or a no, and taking that back.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
vi.mock('../lib/api.js', async original => ({ ...(await original()), api: vi.fn(async () => { throw new Error('offline') }) }))
const nav = vi.fn()
vi.mock('react-router-dom', () => ({ useNavigate: () => nav }))
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import CoachWeek from './CoachWeek.jsx'
import { food, useFood } from '../lib/food/live.ts'
import { addFoods, saveSetup, setTarget } from '../lib/food/log.ts'
import { checkIn, targetOn } from '../lib/food/plan.ts'
import { dayOf, shiftDay } from '../lib/food/diary.ts'
import { loadCatalogue } from '../lib/food/catalogue.ts'
import { setLang } from '../lib/i18n.js'
import { todayISO } from '../lib/format.js'

const today = todayISO()
const v = { kcal: 2200, protein: 160, carbs: 200, fat: 70, fibre: null, sugar: null, satFat: null, sodium: null }
const docs = () => useFood.getState().docs
function App() {
  const sheets = useUI(s => s.sheets)
  return <><CoachWeek />{sheets.map(s => <div key={s.id} className="sheet">{s.render(() => useUI.getState().closeSheet(s.id))}</div>)}</>
}
let host, root
const mount = async () => { await act(async () => { root.render(<App />) }); await act(async () => { await loadCatalogue() }) }
const top = () => [...host.querySelectorAll('.sheet')].at(-1) || host
const click = async text => {
  const el = [...top().querySelectorAll('button')].find(b => (b.getAttribute('aria-label') || b.textContent).includes(text))
  expect(el, text).toBeTruthy(); await act(async () => { el.click() })
}
const undo = () => act(async () => { useUI.getState().runToastAction() })
/** Eight weeks up to yesterday. */
const lived = ({ perWeek = -0.3, protein = 160, items } = {}) => {
  const bodyweight = []
  for (let i = 56; i >= 1; i--) {
    addFoods(shiftDay(today, -i), 'lunch', items ?? [{ src: 'quick', name: '', v: { ...v, protein } }])
    bodyweight.push({ d: shiftDay(today, -i), w: 85 - perWeek * i / 7 })
  }
  saveSetup({ heightCm: 180, activity: 'sitting', trainingDays: 4 })
  setTarget(shiftDay(today, -60), { kcal: 2200, protein: 160, carbs: 220, fat: 75 })
  useStore.setState(s => ({ S: { ...s.S, bodyweight, sex: 'male', birthYear: Number(today.slice(0, 4)) - 36, rateGoal: { dir: 'lose', by: 'w', lo: 0.2, hi: 0.4 } } }))
}

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  nav.mockClear()
  useStore.setState(s => ({ user: null, S: { ...s.S, unit: 'kg', bodyweight: [], workouts: [], routines: [], week: {}, modules: undefined, targetW: null, rateGoal: null, sex: undefined, birthYear: undefined } }))
  await food.forget('guest'); await food.open()
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => { useUI.getState().closeAll(); root.unmount() }); host.remove(); await setLang('en') })

describe('the Coach tab without an AI', () => {
  it('says when the first review comes and what it needs', async () => {
    await mount()
    expect(host.textContent).toContain('Your first review comes on')
    expect(host.textContent).toContain('Food0 of 4 full days')
    expect(host.textContent).toContain('Weight0 of 6 weigh-ins')
  })
  it('shows the week and suggests protein, with the foods that have it', async () => {
    lived({ protein: 118 })
    addFoods(shiftDay(today, -20), 'dinner', [{ src: 'own', ref: 'own:tofu', name: 'Tofu', v: { ...v, kcal: 144, protein: 17 }, amount: { q: 200 } }, { src: 'own', ref: 'own:rice', name: 'Rice', v: { ...v, kcal: 130, protein: 3 }, amount: { q: 400 } }])
    await mount()
    expect(host.textContent).toContain('Down 0.3\u00a0kg a week')
    expect(host.textContent).toContain('Get closer to your protein target')
    expect(host.textContent).toContain('You averaged 42 g a day under it. Protein helps you keep muscle while you lose weight.')
    await click('High-protein foods')
    expect(top().textContent).toContain('Tofu'); expect(top().textContent).not.toContain('Rice')
    await click('Add Tofu')
    expect(dayOf(docs(), today).map(x => x.entry.name)).toEqual(['Tofu'])
  })
  it('takes no for an answer, and that can be undone', async () => {
    lived({ protein: 118 }); await mount()
    await click('Skip')
    expect(host.textContent).toContain('Done for this week'); expect(host.textContent).not.toContain('Get closer')
    await undo()
    expect(host.textContent).toContain('Get closer to your protein target')
  })
  it('changes the target only on a yes, all of it undone at once', async () => {
    lived({ perWeek: -0.8 }); await mount()
    expect(host.textContent).toContain('Eat a bit more')
    expect(targetOn(docs(), today).kcal).toBe(2200)
    await click('Use ')
    expect(targetOn(docs(), today).kcal).toBeGreaterThan(2200)
    expect(host.textContent).toContain('Done for this week')
    await undo()
    expect(targetOn(docs(), today).kcal).toBe(2200); expect(host.textContent).toContain('Eat a bit more')
  })
  it('one no also answers the food check-in', async () => {
    lived({ perWeek: -0.8 }); await mount()
    expect(checkIn(docs(), useStore.getState().S, today)?.kind).toBe('ready')
    await click('Skip')
    expect(checkIn(docs(), useStore.getState().S, today)).toBeNull()
  })
  it('does not call a rising weight losing', async () => {
    lived({ perWeek: 0.5 }); await mount()
    expect(host.textContent).toContain('Up 0.5'); expect(host.textContent).toContain('You want to lose, but your weight is not going down.')
  })
  it('says what is missing instead of guessing', async () => {
    addFoods(shiftDay(today, -7), 'lunch', [{ src: 'quick', name: '', v }]); await mount()
    expect(host.textContent).toContain('Not enough weigh-ins')
    expect(host.textContent).toContain('To say more, it needs 4 full days of food and 6 weigh-ins over at least 10 days.')
  })
  it('leaves food out when its module is off', async () => {
    lived({ protein: 100 }); useStore.setState(s => ({ S: { ...s.S, modules: { food: false } } })); await mount()
    expect([...host.querySelectorAll('.td-row-l')].map(e => e.textContent)).toEqual(['Weight', 'Training'])
    expect(host.textContent).not.toContain('protein')
  })
  it('speaks French', async () => {
    lived({ protein: 118 }); await setLang('fr'); await mount()
    expect(host.textContent).toContain('Rapproche-toi de ta cible de protéines')
  })
})
