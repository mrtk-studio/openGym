// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../api.js', () => ({ api: vi.fn(async () => { throw new Error('offline') }) }))
import { food, useFood } from './live.ts'
import { dayOf, savedMeals } from './diary.ts'
import { addFoods, changeEntry, deleteEntry, deleteMeal, saveMeal } from './log.ts'
import type { SavedItem, Values } from './types.ts'

const v: Values = { kcal: 100, protein: 5, carbs: null, fat: null, fibre: null, sugar: null, satFat: null, sodium: null }
const egg: SavedItem = { src: 'cnf', ref: 'cnf:1', name: 'Egg', v, amount: { q: 50 } }
const toast: SavedItem = { src: 'cnf', ref: 'cnf:2', name: 'Toast', v, amount: { q: 30 } }
const DAY = '2026-12-31'
const day = (d = DAY) => dayOf(useFood.getState().docs, d)
const names = () => day().map(x => x.entry.name)

beforeEach(async () => { await food.forget('guest'); await food.open() })

describe('logging', () => {
  it('adds foods to a meal in order, and Undo takes exactly those back', () => {
    addFoods(DAY, 'lunch', [egg])
    const undo = addFoods(DAY, 'dinner', [toast, egg])
    expect(day().map(x => x.entry.meal + ' ' + x.entry.name)).toEqual(['lunch Egg', 'dinner Toast', 'dinner Egg'])
    undo()
    expect(names()).toEqual(['Egg'])
  })
  it('takes each food to its own meal when asked to (repeat yesterday)', () => {
    addFoods(DAY, ['breakfast', 'dinner'], [egg, toast])
    expect(day().map(x => x.entry.meal)).toEqual(['breakfast', 'dinner'])
  })
  it('changes amount and meal and can put them back', () => {
    addFoods(DAY, 'lunch', [egg])
    const undo = changeEntry(day()[0]!, { amount: { q: 100 }, meal: 'dinner' })
    expect(day()[0]!.entry).toMatchObject({ amount: { q: 100 }, meal: 'dinner', name: 'Egg' })
    undo()
    expect(day()[0]!.entry).toMatchObject({ amount: { q: 50 }, meal: 'lunch' })
  })
  it('deletes, and Undo brings it back where it stood', () => {
    addFoods(DAY, 'lunch', [egg, toast])
    const undo = deleteEntry(day()[0]!)
    expect(names()).toEqual(['Toast'])
    undo()
    expect(names()).toEqual(['Egg', 'Toast'])
  })
  it('writes a day into its own month', () => {
    addFoods('2026-11-30', 'lunch', [egg])
    expect(Object.keys(useFood.getState().docs)).toEqual(['2026-11'])
  })
})

it('saved meals: save, rename, delete, undo; days already logged stay as they are', () => {
  addFoods(DAY, 'lunch', [egg])
  saveMeal('Usual', [egg, toast])
  const [m] = savedMeals(useFood.getState().docs)
  saveMeal('Weekday', m!.meal.items, m!.id)
  expect(savedMeals(useFood.getState().docs).map(x => x.meal.name)).toEqual(['Weekday'])
  const undo = deleteMeal(savedMeals(useFood.getState().docs)[0]!)
  expect(savedMeals(useFood.getState().docs)).toEqual([])
  undo()
  expect(savedMeals(useFood.getState().docs)[0]!.meal).toMatchObject({ name: 'Weekday', items: [egg, toast] })
  expect(names()).toEqual(['Egg'])
})
