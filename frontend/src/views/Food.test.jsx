// @vitest-environment happy-dom
// The food diary as someone uses it: from Today's card to a logged day, with real search and storage.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
vi.mock('../lib/api.js', async original => ({ ...(await original()), api: vi.fn(async () => { throw new Error('offline') }) }))
const nav = vi.fn()
vi.mock('react-router-dom', () => ({ useNavigate: () => nav }))
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import FoodCard from '../components/food/FoodCard.jsx'
import Food from './Food.jsx'
import { food, useFood } from '../lib/food/live.ts'
import { addFoods } from '../lib/food/log.ts'
import { dayOf, savedMeals, shiftDay } from '../lib/food/diary.ts'
import { loadCatalogue } from '../lib/food/catalogue.ts'
import { cardState } from '../lib/page-layout.js'
import { setLang } from '../lib/i18n.js'
import { todayISO } from '../lib/format.js'

const v = { kcal: 100, protein: 5, carbs: 10, fat: 2, fibre: null, sugar: null, satFat: null, sodium: null }
const item = (name, over = {}) => ({ src: 'cnf', ref: 'cnf:x' + name, name, v, amount: { q: 50 }, ...over })
const today = todayISO()
const day = (d = today) => dayOf(useFood.getState().docs, d).map(x => x.entry)

function App({ children }) {
  const sheets = useUI(s => s.sheets)
  return <>{children}{sheets.map(s => <div key={s.id} className="sheet">{s.render(() => useUI.getState().closeSheet(s.id))}</div>)}</>
}
let host, root
const mount = async el => { await act(async () => { root.render(<App>{el}</App>) }); await act(async () => { await loadCatalogue() }) }
const top = () => [...host.querySelectorAll('.sheet')].at(-1) || host
const btn = (text, where = top()) => [...where.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') || b.textContent).includes(text))
const click = async el => { expect(el).toBeTruthy(); await act(async () => { el.click() }) }
const type = async (label, value) => {
  const input = [...top().querySelectorAll('input')].find(i => i.getAttribute('aria-label') === label || top().querySelector(`label[for="${i.id}"]`)?.textContent === label)
  expect(input, label).toBeTruthy()
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })) })
}
const submit = () => act(async () => { top().querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
const undo = () => act(async () => { useUI.getState().runToastAction() })

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  nav.mockClear()
  useStore.setState(s => ({ user: null, S: { ...s.S, layout: undefined } }))
  await food.forget('guest'); await food.open()
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => { useUI.getState().closeAll(); root.unmount() }); host.remove(); await setLang('en') })

describe('Food on Today', () => {
  it('is one quiet line until something was logged, and can be put away, and brought back', async () => {
    await mount(<FoodCard />)
    expect(host.textContent).toBe('Track what you eat')
    await click(btn('Track what you eat')); expect(nav).toHaveBeenCalledWith('/food')
    await click(btn('Hide food from Today'))
    expect(cardState(useStore.getState().S, 'home', 'food')).toBe('hidden')
    await undo()
    expect(cardState(useStore.getState().S, 'home', 'food')).toBe('shown')
  })
  it('shows today, and says at least when a value is not known', async () => {
    addFoods(today, 'lunch', [item('Egg'), item('Soup', { v: { ...v, protein: null } })])
    addFoods(shiftDay(today, -1), 'lunch', [item('Old', { amount: { q: 900 } })])
    await mount(<FoodCard />)
    expect(host.textContent).toContain('100 kcal')
    expect(host.textContent).toContain('Protein at least 3 g')
  })
  it('logs a food eaten before in three taps: Add food, plus', async () => {
    addFoods(shiftDay(today, -1), 'lunch', [item('Egg')])
    await mount(<FoodCard />)
    await click(btn('Add food'))
    expect(top().textContent).toContain('Eat again')
    await click(btn('Add Egg, 50 g · 50 kcal'))
    expect(day()).toMatchObject([{ name: 'Egg', amount: { q: 50 } }])
    await undo()
    expect(day()).toEqual([])
  })
})

describe('the Food screen', () => {
  it('finds a Canadian food, sets the amount and logs it at the meal it was opened from', async () => {
    await mount(<Food />)
    await click(btn('Add to Dinner'))
    await type('Search foods', 'cheddar')
    await click([...top().querySelectorAll('.fd-add button')][0])
    expect(top().textContent).toContain('Canadian Nutrient File')
    await click([...top().querySelectorAll('.fd-pill')].find(b => b.textContent === 'g'))
    await type('Amount', '30')
    await submit()
    expect(day()).toMatchObject([{ src: 'cnf', meal: 'dinner', amount: { q: 30 } }])
    expect(day()[0].name).toMatch(/cheddar/i)
    expect(day()[0].nameFr).toBeTruthy()
    for (const k of ['units', 'start', 'ml']) expect(day()[0]).not.toHaveProperty(k)
  })
  it('takes an amount of nothing, or nonsense, for no amount', async () => {
    addFoods(today, 'lunch', [item('Egg')])
    await mount(<Food />)
    await click(btn('Egg'))
    for (const bad of ['', '0', 'abc']) { await type('Amount', bad); expect(btn('Save').disabled).toBe(true); expect(top().textContent).toContain('– kcal') }
    await submit()
    expect(day()[0].amount).toEqual({ q: 50 })
  })
  it('changes the meal, deletes, and undoes', async () => {
    addFoods(today, 'lunch', [item('Egg')])
    await mount(<Food />)
    await click(btn('Egg')); await click(btn('Dinner')); await submit()
    expect(day()[0].meal).toBe('dinner')
    await click(btn('Egg')); await click(btn('Delete'))
    expect(day()).toEqual([])
    await undo(); expect(day()[0].meal).toBe('dinner')
  })
  it('a quick entry needs only calories, and what it does not know stays unknown', async () => {
    await mount(<Food />)
    await click(btn('Add to Lunch')); await click(btn('Quick entry'))
    await type('Calories', '650'); await submit()
    expect(day()).toMatchObject([{ src: 'quick', name: '', meal: 'lunch', v: { kcal: 650, protein: null } }])
    expect(day()[0]).not.toHaveProperty('ref')
    await act(async () => { useUI.getState().closeAll() })
    expect(host.textContent).toContain('at least 0 g')
    await click(btn('650')); await type('Protein (optional)', '40'); await submit()
    expect(day()[0].v).toMatchObject({ kcal: 650, protein: 40, fat: null })
  })
  it('repeats yesterday with what was not unticked, each at its own meal', async () => {
    addFoods(shiftDay(today, -1), ['breakfast', 'lunch', 'dinner'], [item('Oats'), item('Soup'), item('Rice')])
    await mount(<Food />)
    await click(btn('Repeat yesterday'))
    await click(top().querySelectorAll('input[type=checkbox]')[1])
    expect(btn('Add 2 foods')).toBeTruthy()
    await submit()
    expect(day().map(e => e.meal + ' ' + e.name)).toEqual(['breakfast Oats', 'dinner Rice'])
    expect(btn('Repeat yesterday')).toBeUndefined()
  })
  it('goes back in time, never forward past today', async () => {
    addFoods(shiftDay(today, -1), 'lunch', [item('Soup')])
    await mount(<Food />)
    expect(btn('Next day').disabled).toBe(true)
    await click(btn('Previous day'))
    expect(host.textContent).toContain('Yesterday'); expect(host.textContent).toContain('Soup')
    await click(btn('Next day')); expect(btn('Next day').disabled).toBe(true)
  })
  it('saves a meal, logs it whole, renames and deletes it', async () => {
    addFoods(today, 'lunch', [item('Egg'), item('Toast')])
    await mount(<Food />)
    await click(btn('Save as meal')); await type('Name', 'Usual'); await submit()
    await click(btn('Add to Dinner')); await click(btn('Add Usual, 2 foods · 100 kcal'))
    expect(day().filter(e => e.meal === 'dinner').map(e => e.name)).toEqual(['Egg', 'Toast'])
    await click(btn('Usual')); await type('Name', 'Weekday'); await submit()
    expect(savedMeals(useFood.getState().docs)[0].meal.name).toBe('Weekday')
    await click(btn('Weekday')); await click(btn('Delete meal'))
    expect(savedMeals(useFood.getState().docs)).toEqual([])
    expect(day()).toHaveLength(4)
  })
  it('says so when nothing matches, and speaks French with French food names', async () => {
    addFoods(today, 'lunch', [item('Egg', { nameFr: 'Oeuf' })])
    await setLang('fr')
    await mount(<Food />)
    expect(host.textContent).toContain('Oeuf'); expect(host.textContent).toContain('Midi')
    await click(btn('Ajouter : Soir')); await type('Rechercher un aliment', 'zzzz')
    expect(top().textContent).toContain('Aucun résultat pour « zzzz »')
  })
})

describe('packaged food', () => {
  const api = async () => (await import('../lib/api.js')).api
  const signIn = () => useStore.setState({ user: { id: 'food-test' } })
  const code = '068100084245'
  const product = { name: 'Peanut Butter', brand: 'Kraft', v: { ...v, kcal: 600 }, units: [{ en: '1 serving (15 g)', fr: '1 portion (15 g)', g: 15 }] }
  const look = async n => { await type('Barcode number', n); await submit(); await act(async () => {}) }
  const text = () => top().textContent
  const kept = () => useFood.getState().docs.main?.items ?? {}
  afterEach(async () => { (await api()).mockReset().mockImplementation(async () => { throw new Error('offline') }); await food.forget('food-test') })

  it('is found by its number, logged with its serving, and found again without the server', async () => {
    await mount(<Food />)
    signIn(); await act(async () => { await food.follow() })
    ;(await api()).mockImplementation(async path => { if (path.startsWith('/api/food/product')) return { product }; throw new Error('offline') })
    await click(btn('Scan'))
    expect(text()).toContain('No camera available here')
    await look(code)
    expect(text()).toContain('Kraft · Open Food Facts')
    expect(text()).toContain('90 kcal')
    await submit()
    expect(day()).toMatchObject([{ src: 'off', ref: 'off:0068100084245', brand: 'Kraft', amount: { q: 1, unit: { g: 15 } } }])
    expect(day()[0].units).toBeUndefined()
    ;(await api()).mockImplementation(async () => { throw new Error('offline') })
    await click(btn('Scan')); await look('0068100084245')
    expect(text()).toContain('Peanut Butter')
  })
  it('that nobody knows is typed from its label once, and the next scan finds it', async () => {
    await mount(<Food />)
    await click(btn('Scan')); await look('068100084246')
    expect(text()).toContain('Check the number')
    await look(code)
    expect(text()).toContain('looked up when you’re signed in')
    await click(btn('Add from the label'))
    expect(text()).toContain('Barcode 0068100084245')
    await type('Food name', 'Granola'); await type('Serving size', '4'); await type('Calories', '220'); await type('Protein', '5')
    expect(text()).toContain('Too much for this serving')
    expect(btn('Save and set the amount').disabled).toBe(true)
    await type('Serving size', '40')
    await submit()
    expect(text()).toContain('From the label')
    await type('Amount', '2'); await submit()
    expect(day()).toMatchObject([{ src: 'own', name: 'Granola', v: { kcal: 550, protein: 12.5, carbs: null }, amount: { q: 2 } }])
    await click(btn('Scan')); await look(code)
    expect(text()).toContain('Granola')
  })
  it('with wrong values is corrected for next time, and past days stay', async () => {
    addFoods(shiftDay(today, -1), 'lunch', [item('Bar', { src: 'off', ref: 'off:0068100084245', brand: 'X' })])
    await mount(<Food />)
    await click(btn('Add to Lunch')); await click([...top().querySelectorAll('.fd-add button')][0])
    await click(btn('Correct the values'))
    await type('Serving size', '50'); await type('Calories', '200'); await submit()
    await submit()
    expect(day()).toMatchObject([{ src: 'own', name: 'Bar', brand: 'X', v: { kcal: 400 } }])
    expect(day(shiftDay(today, -1))).toMatchObject([{ src: 'off', v: { kcal: 100 } }])
    expect(Object.keys(kept())).toEqual(['own:0068100084245'])
    // The sheet is still open on the same row: its plus adds the corrected food.
    await click([...top().querySelectorAll('.fd-add .fd-round')][0])
    expect(day().map(x => x.v.kcal)).toEqual([400, 400])
  })
  it('known without calories goes to its label with what is known', async () => {
    await mount(<Food />); signIn(); await act(async () => { await food.follow() })
    ;(await api()).mockImplementation(async path => { if (path.startsWith('/api/food/product')) return { product: { ...product, v: { ...v, kcal: null } } }; throw new Error('offline') })
    await click(btn('Scan')); await look(code)
    expect(text()).toContain('but not its calories')
    await click(btn('Add from the label'))
    expect([...top().querySelectorAll('input')].slice(0, 3).map(i => i.value)).toEqual(['Peanut Butter', 'Kraft', '15'])
  })
  it('a drink is measured in mL only', async () => {
    await mount(<Food />)
    await click(btn('Search')); await type('Search foods', 'zzkefir'); await click(btn('Add from the label'))
    expect(top().querySelector('input').value).toBe('zzkefir')
    await type('Serving size', '250'); await type('Calories', '150'); await click([...top().querySelectorAll('.fd-pill')].find(b => b.textContent === 'mL')); await submit()
    expect([...top().querySelectorAll('.fd-pill')].map(b => b.textContent).slice(0, 2)).toEqual(['mL', '1 serving (250 mL)'])
    await submit()
    expect(day()).toMatchObject([{ name: 'zzkefir', v: { kcal: 60 }, amount: { q: 1, unit: { g: 250 } } }])
  })
})
