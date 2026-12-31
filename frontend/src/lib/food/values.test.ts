import { describe, expect, it } from 'vitest'
import { grams, mealAt, parseAmount, parseValue, scaled, sum } from './values.ts'
import type { Values } from './types.ts'

const v = (o: Partial<Values>): Values => ({ kcal: null, protein: null, carbs: null, fat: null, fibre: null, sugar: null, satFat: null, sodium: null, ...o })

describe('food values', () => {
  it('picks the meal by the time of day', () => {
    const at = (h: number, m: number) => mealAt(new Date(2026, 11, 31, h, m))
    expect([at(0, 5), at(10, 29), at(10, 30), at(14, 59), at(15, 0), at(20, 59), at(21, 0)])
      .toEqual(['breakfast', 'breakfast', 'lunch', 'lunch', 'dinner', 'dinner', 'snacks'])
  })
  it('scales per 100 g to the amount eaten and leaves unknown unknown', () => {
    const e = { src: 'cnf' as const, v: v({ kcal: 89, protein: 1.09 }), amount: { q: 2, unit: { en: '1 medium', g: 118 } } }
    expect(grams(e.amount)).toBe(236)
    expect(scaled(e).kcal).toBeCloseTo(210.04)
    expect(scaled(e).fibre).toBeNull()
    expect(scaled({ src: 'quick', v: v({ kcal: 500 }) }).kcal).toBe(500)
  })
  it('adds up what is known and says which totals are only a minimum', () => {
    const t = sum([{ src: 'quick', v: v({ kcal: 100, protein: 10 }) }, { src: 'quick', v: v({ kcal: 50 }) }])
    expect(t.kcal).toEqual({ value: 150, atLeast: false })
    expect(t.protein).toEqual({ value: 10, atLeast: true })
    expect(t.fat).toEqual({ value: 0, atLeast: true })
    expect(sum([]).kcal).toEqual({ value: 0, atLeast: false })
  })
  it('reads numbers as English and French type them', () => {
    expect([parseValue('1,5'), parseValue('2,300'), parseValue('2 300'), parseValue('.5'), parseValue('1/2'), parseValue('abc'), parseValue(''), parseValue('-1'), parseValue('0')])
      .toEqual([1.5, 2300, 2300, 0.5, 0.5, null, null, null, 0])
    expect(parseAmount('0')).toBeNull()
    expect(parseAmount('1/0')).toBeNull()
  })
})
