import { describe, expect, it } from 'vitest'
import { amountText, dayOf, eatAgain, hasEntries, keyOf, lastUses, savedMeals, shiftDay } from './diary.ts'
import type { Entry, FoodDocs, MealId, Values } from './types.ts'

const v: Values = { kcal: 100, protein: 5, carbs: null, fat: null, fibre: null, sugar: null, satFat: null, sodium: null }
const e = (d: string, meal: MealId, ref: string, over: Partial<Entry> = {}): Entry => ({ t: 1, d, meal, at: 1, src: 'cnf', ref, name: ref, v, amount: { q: 100 }, ...over })
const docs = (...list: Entry[]): FoodDocs => {
  const out: FoodDocs = {}
  list.forEach((x, i) => { (out[x.d.slice(0, 7)] ??= { items: {} }).items['e' + i] = x })
  return out
}

describe('a day', () => {
  it('has its entries in the order they were logged, without deleted or unreadable ones', () => {
    const d = docs(e('2026-12-31', 'lunch', 'b', { at: 2 }), e('2026-12-31', 'lunch', 'a', { at: 1 }), e('2026-12-30', 'lunch', 'c'))
    d['2026-12']!.items.x = { t: 9, gone: true }
    d['2026-12']!.items.y = { t: 9, kind: 'later', d: '2026-12-31' }
    d['2026-12']!.items.z = { t: 9, d: '2026-12-31', meal: 'brunch', name: 'z', v }
    expect(dayOf(d, '2026-12-31').map(x => x.entry.name)).toEqual(['a', 'b'])
    expect(dayOf(d, '2026-11-02')).toEqual([])
    expect(hasEntries(d)).toBe(true)
    expect(hasEntries({ '2026-12': { items: { x: { t: 9, gone: true } } }, main: { items: { m: { t: 1, kind: 'meal' } } } })).toBe(false)
  })
  it('steps over month, year and clock changes', () => {
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftDay('2026-03-08', 1)).toBe('2026-03-09')
    expect(shiftDay('2028-03-01', -1)).toBe('2028-02-29')
  })
})

describe('eat again', () => {
  const today = '2026-12-31'
  const names = (d: FoodDocs, meal: MealId = 'breakfast') => eatAgain(d, meal, today).map(x => x.name)
  it('puts what this meal usually is first, then the latest', () => {
    expect(names(docs(
      e('2026-12-01', 'breakfast', 'oats'), e('2026-12-02', 'breakfast', 'oats'), e('2026-12-20', 'breakfast', 'eggs'),
      e('2026-12-29', 'dinner', 'rice'), e('2026-12-30', 'dinner', 'fish')))).toEqual(['oats', 'eggs', 'fish', 'rice'])
  })
  it('lists a food once, with the amount used last, at any meal', () => {
    const again = eatAgain(docs(e('2026-12-01', 'breakfast', 'oats', { amount: { q: 40 } }), e('2026-12-05', 'lunch', 'oats', { amount: { q: 60 } })), 'breakfast', today)
    expect(again).toHaveLength(1)
    expect(again[0]!.amount).toEqual({ q: 60 })
    expect(again[0]).not.toHaveProperty('d')
    expect(again[0]).not.toHaveProperty('meal')
  })
  it('looks back 90 days', () => {
    expect(names(docs(e('2026-10-03', 'lunch', 'in'), e('2026-10-02', 'lunch', 'out')))).toEqual(['in'])
  })
  it('takes a quick entry by its name, whatever its case, and leaves out nameless ones', () => {
    const quick = (d: string, name: string) => e(d, 'lunch', '', { src: 'quick', ref: undefined, amount: undefined, name })
    expect(names(docs(quick('2026-12-01', 'Pho'), quick('2026-12-02', 'pho'), quick('2026-12-03', '')))).toEqual(['pho'])
  })
  it('search knows the last amount of a food however long ago', () => {
    const uses = lastUses(docs(e('2025-01-01', 'lunch', 'cnf:1', { amount: { q: 33 } })))
    expect(uses.get(keyOf({ src: 'cnf', ref: 'cnf:1', name: 'x', v }))?.amount).toEqual({ q: 33 })
  })
})

it('saved meals come by name, without broken or deleted ones', () => {
  const items = [{ src: 'cnf' as const, ref: 'a', name: 'a', v }]
  expect(savedMeals({ main: { items: {
    1: { t: 1, kind: 'meal', name: 'zed', items }, 2: { t: 1, kind: 'meal', name: 'Éclair day', items }, 3: { t: 2, gone: true }, 4: { t: 1, kind: 'target' }, 5: { t: 1, kind: 'meal', name: 'x' },
  } } }).map(m => m.meal.name)).toEqual(['Éclair day', 'zed'])
})

describe('amounts in words', () => {
  const n = (x: number) => String(x)
  const unit = (en: string, fr?: string) => ({ en, fr, g: 10 })
  it.each([
    [{ q: 175 }, 'en', '175 g'],
    [{ q: 1, unit: unit('1 medium', '1 moyenne') }, 'en', '1 medium'],
    [{ q: 1, unit: unit('1 medium', '1 moyenne') }, 'fr', '1 moyenne'],
    [{ q: 2, unit: unit('1 slice') }, 'fr', '2 × 1 slice'],
    [{ q: 2, unit: unit('250 ml') }, 'en', '500 mL'],
    [{ q: 0.5, unit: unit('250 ml, chopped') }, 'en', '125 mL, chopped'],
    [{ q: 200, unit: unit('ml') }, 'en', '200 mL'],
  ])('%j in %s is %s', (a, lang, text) => expect(amountText(a, lang as string, n)).toBe(text))
})
