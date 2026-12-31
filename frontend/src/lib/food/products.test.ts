import { beforeEach, describe, expect, it, vi } from 'vitest'
const api = vi.hoisted(() => vi.fn())
vi.mock('../api.js', () => ({ api, remoteAuth: () => null }))
const state = vi.hoisted(() => ({ user: { id: 'a' } as object | null }))
vi.mock('../../store/useStore.js', () => ({ useStore: { getState: () => state } }))
import { eatAgain, lastUses, savedMeals } from './diary.ts'
import { searchable } from './catalogue.ts'
import { foodFor } from './find.ts'
import { keptFoods, readFood, sameFood } from './kept.ts'
import { foodFromLabel, labelOf, tooMuch } from './label.ts'
import { lookUp, productCode } from './products.ts'
import type { FoodDocs, SavedItem, Values } from './types.ts'

const none: Values = { kcal: null, protein: null, carbs: null, fat: null, fibre: null, sugar: null, satFat: null, sodium: null }
const fail = (status?: number) => Object.assign(new Error('x'), status ? { status } : {})

describe('the number of a product', () => {
  it('is the same however it is written', () => {
    for (const s of ['068100084245', '0068100084245', '0 68100-08424 5', '00068100084245']) expect(productCode(s), s).toEqual({ id: '0068100084245', ask: ['0068100084245'] })
  })
  it('of a short code is looked up long and short', () => {
    expect(productCode('06827465')).toEqual({ id: '0068274000065', ask: ['0068274000065', '06827465'] })
    expect(productCode('06827465', 'upce')?.id).toBe('0068274000065')
    expect(productCode('96385074')).toEqual({ id: '96385074', ask: ['96385074'] })
  })
  it('is refused when a digit is wrong or it is no product', () => {
    for (const s of ['0068100084246', '12345678', '', 'https://opengym.ch', '123', '123456789012345']) expect(productCode(s), s).toBeNull()
  })
})

describe('looking a product up', () => {
  beforeEach(() => { api.mockReset(); state.user = { id: 'a' }; vi.stubGlobal('navigator', { onLine: true }) })
  const code = productCode('06827465')!
  it('asks the server and gives back a food', async () => {
    api.mockResolvedValue({ product: { name: 'Water', v: { kcal: 0, protein: 'x' }, units: [{ en: '1 serving (500 mL)', g: 500 }, { en: 'bad', g: 0 }], ml: 1 } })
    expect(await lookUp(code)).toEqual({ food: { src: 'off', ref: 'off:0068274000065', name: 'Water', v: { ...none, kcal: 0 }, units: [{ en: '1 serving (500 mL)', g: 500 }], ml: 1, start: { q: 1, unit: { en: '1 serving (500 mL)', g: 500 } } } })
    expect(api).toHaveBeenCalledWith('/api/food/product?code=0068274000065&code=06827465')
  })
  it('tells apart unknown, offline, signed out and a database that does not answer', async () => {
    api.mockResolvedValueOnce({ product: null }); expect(await lookUp(code)).toEqual({ why: 'missing' })
    api.mockRejectedValueOnce(fail()); expect(await lookUp(code)).toEqual({ why: 'offline' })
    api.mockRejectedValueOnce(fail(401)); expect(await lookUp(code)).toEqual({ why: 'guest' })
    api.mockRejectedValueOnce(fail(502)); expect(await lookUp(code)).toEqual({ why: 'failed' })
    api.mockRejectedValueOnce(fail(404)); expect(await lookUp(code)).toEqual({ why: 'failed' })
    api.mockClear(); state.user = null
    expect(await lookUp(code)).toEqual({ why: 'guest' })
    vi.stubGlobal('navigator', { onLine: false }); expect(await lookUp(code)).toEqual({ why: 'offline' })
    expect(api).not.toHaveBeenCalled()
  })
})

describe('a label', () => {
  it('gives values per serving, kept per 100', () => {
    const food = foodFromLabel({ name: ' Bar ', brand: '', size: 40, liquid: false, v: { ...none, kcal: 180, protein: 10, sodium: 90 } }, 'own:1')
    expect(food).toEqual({ src: 'own', ref: 'own:1', name: 'Bar', v: { ...none, kcal: 450, protein: 25, sodium: 225 }, units: [{ en: '1 serving (40 g)', fr: '1 portion (40 g)', g: 40 }], start: { q: 1, unit: { en: '1 serving (40 g)', fr: '1 portion (40 g)', g: 40 } } })
    expect(labelOf(food)).toEqual({ name: 'Bar', brand: '', size: 40, liquid: false, v: { ...none, kcal: 180, protein: 10, sodium: 90 } })
  })
  it('of a food without a serving starts from 100 g, never from the whole package', () => {
    const jar = readFood({ name: 'Jar', v: { ...none, kcal: 600, fat: 50 }, units: [{ en: '1 package (1000 g)', g: 1000 }] }, 'off:1')!
    expect(jar.start).toEqual({ q: 100 })
    expect(labelOf(jar)).toMatchObject({ size: 100, v: { ...none, kcal: 600, fat: 50 } })
    expect(labelOf(undefined).size).toBeNull()
  })
  it('of a drink is in mL', () => {
    const food = foodFromLabel({ name: 'Milk', brand: 'X', size: 250, liquid: true, v: { ...none, kcal: 120 } }, 'own:2')
    expect([food.ml, food.units[0]!.en, food.v.kcal]).toEqual([1, '1 serving (250 mL)', 48])
  })
  it('is questioned when a serving cannot hold what was typed', () => {
    expect(tooMuch(4, { ...none, kcal: 180, protein: 10 })).toEqual(['kcal', 'protein'])
    expect(tooMuch(14, { ...none, kcal: 120, fat: 14 })).toEqual([])
    expect(tooMuch(1, { ...none, kcal: 10, fat: 1 })).toEqual([])
    expect(tooMuch(5, { ...none, sodium: 1960 })).toEqual([])
  })
})

describe('kept foods', () => {
  const amount = { q: 1, unit: { en: '1 serving (40 g)', g: 40 } }
  const off = { kind: 'food', src: 'off', ref: 'off:0068100084245', name: 'Bar', v: { ...none, kcal: 999 }, units: [], t: 1 }
  const own = { ...off, src: 'own', ref: 'own:0068100084245', v: { ...none, kcal: 450 }, t: 2 }
  const entry = { src: 'off', ref: off.ref, name: 'Bar', v: off.v, amount, d: '2026-12-30', meal: 'lunch', at: 1, t: 1 }
  const docs = (main: object) => ({ main: { items: main }, '2026-12': { items: { e: entry } } }) as unknown as FoodDocs
  it('are found by barcode, what was typed from the label first', () => {
    expect(keptFoods({}).byCode('0068100084245')).toBeUndefined()
    expect(keptFoods(docs({ [off.ref]: off })).byCode('0068100084245')?.src).toBe('off')
    const both = keptFoods(docs({ [off.ref]: off, [own.ref]: own }))
    expect(both.byCode('0068100084245')?.src).toBe('own')
    expect(both.foods.map(f => f.ref)).toEqual([own.ref])
  })
  it('correct what is eaten again, never what was eaten', () => {
    const d = docs({ [off.ref]: off, [own.ref]: own, m: { kind: 'meal', name: 'M', items: [{ ...entry, d: undefined }], t: 1 } })
    expect(eatAgain(d, 'lunch', '2026-12-31')).toEqual([{ src: 'own', ref: own.ref, name: 'Bar', v: own.v, amount }])
    expect([...lastUses(d).keys()]).toEqual([own.ref])
    expect(savedMeals(d)[0]!.meal.items[0]!.v.kcal).toBe(450)
    expect(d['2026-12']!.items.e).toBe(entry)
  })
  it('lend their measures to what was logged before they were corrected', () => {
    const list = [searchable(readFood({ ...own, ml: 1, units: [amount.unit, { en: '1 serving (50 mL)', g: 50 }] }, own.ref)!)]
    const food = foodFor(entry as unknown as SavedItem, list)
    expect(food).toMatchObject({ src: 'off', ref: off.ref, v: { kcal: 999 }, ml: 1 })
    expect(food.units.map(u => u.g)).toEqual([40, 50])
  })
  it('leave alone what this version cannot read', () => {
    const odd = docs({ 'own:1': { kind: 'food', t: 1 }, 'off:2': { kind: 'food', name: 'x', v: null, t: 1 }, 'own:3': { t: 1, gone: true }, x: { ...own } })
    expect(keptFoods(odd).foods).toEqual([])
    expect(readFood(null, 'own:1')).toBeNull()
  })
  it('are not stored again unchanged', () => {
    const f = readFood(own, own.ref)!
    expect(sameFood(own, f)).toBe(true)
    expect(sameFood({ ...own, v: { ...none, kcal: 451 } }, f)).toBe(false)
    expect(sameFood(undefined, f)).toBe(false)
    expect(sameFood({ t: 1, gone: true }, f)).toBe(false)
  })
})
