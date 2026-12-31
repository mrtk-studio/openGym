// The starting target: openNutrition's tests (tests/unit/targets.test.ts, commit 35d65c8) where they
// apply, then the pace and the safe minimum as this app's design has them.
import { describe, expect, it } from 'vitest'
import { floorOf, pace, suggest } from './targets.ts'
import type { About } from './targets.ts'

const base: About = { sex: 'male', birthYear: 1996, heightCm: 180, weightKg: 80, activity: 'sitting', trainingDays: 4 }

describe('the starting target', () => {
  it('uses Mifflin-St Jeor and an activity factor', () => {
    const s = suggest(base, 'hold', 0, 2026) // age 30
    expect(s.resting).toBe(1780) // 800 + 1125 - 150 + 5
    expect(s.burn).toBe(Math.round(1780 * 1.36)) // 1.2 sitting + 4 × 0.04
    expect(s.change).toBe(0)
    expect(s.kcal).toBe(2420)
  })
  it('splits energy into protein and fat per kg and carbs for the rest', () => {
    const s = suggest(base, 'hold', 0, 2026)
    expect(s.protein).toBe(145) // 1.8 g/kg: holding, with four training days
    expect(s.fat).toBe(65) // 0.8 g/kg = 64 -> 65
    expect(s.carbs).toBe(Math.round((2420 - 145 * 4 - 65 * 9) / 4 / 5) * 5)
    expect(s.protein * 4 + s.fat * 9 + s.carbs * 4).toBeGreaterThan(2390)
  })
  it('applies the weekly pace for losing and gaining', () => {
    const lose = suggest(base, 'lose', -0.4, 2026)
    expect(lose.change).toBe(-440)
    expect(lose.protein).toBe(160)
    const gain = suggest(base, 'gain', 0.08, 2026)
    expect(gain.change).toBe(88)
    expect(gain.protein).toBe(160)
  })
  it('never goes below resting energy or the minimum', () => {
    const s = suggest({ ...base, sex: 'female', weightKg: 48, heightCm: 155, birthYear: 1970, trainingDays: 0 }, 'lose', -0.36, 2026)
    expect(s.floored).toBe(true)
    expect(s.kcal).toBeGreaterThanOrEqual(1200)
    expect(s.kcal).toBeGreaterThanOrEqual(s.resting)
    // Resting energy here is 1,453: rounding to tens must not go under it.
    const r = suggest({ ...base, sex: 'average', weightKg: 60, heightCm: 170, birthYear: 1990, trainingDays: 0 }, 'lose', -0.45, 2026)
    expect(r.kcal).toBeGreaterThanOrEqual(r.resting)
  })
  it('"average" is the middle of both, with a minimum of its own', () => {
    const mid = suggest({ ...base, sex: 'average' }, 'hold', 0, 2026)
    expect(mid.resting).toBe(Math.round((suggest(base, 'hold', 0, 2026).resting + suggest({ ...base, sex: 'female' }, 'hold', 0, 2026).resting) / 2))
    expect([floorOf('male'), floorOf('female'), floorOf('average')]).toEqual([1500, 1200, 1350])
  })
  it('keeps fat between a fifth and about a third of the energy', () => {
    const heavy = suggest({ ...base, weightKg: 140, heightCm: 175, trainingDays: 0 }, 'lose', -0.7, 2026)
    expect(heavy.fat * 9).toBeLessThanOrEqual(heavy.kcal * 0.35 + 45)
    const light = suggest({ ...base, weightKg: 45, heightCm: 190, activity: 'feet', trainingDays: 7 }, 'gain', 0.07, 2026)
    expect(light.fat * 9).toBeGreaterThanOrEqual(light.kcal * 0.2 - 45)
  })
})

describe('the pace', () => {
  it('is limited to losing 0.75 % or gaining 0.25 % of body weight a week', () => {
    expect(pace(-1, 80, null)).toEqual({ kgPerWeek: -0.6, limited: true, easing: false, reached: false })
    expect(pace(0.5, 80, null)).toEqual({ kgPerWeek: 0.2, limited: true, easing: false, reached: false })
    expect(pace(-0.4, 80, null)).toEqual({ kgPerWeek: -0.4, limited: false, easing: false, reached: false })
  })
  it('eases off over the last four weeks, to a quarter at the least', () => {
    expect(pace(-0.5, 80, 70)).toMatchObject({ kgPerWeek: -0.5, easing: false })
    expect(pace(-0.5, 71, 70)).toMatchObject({ kgPerWeek: -0.25, easing: true })
    expect(pace(-0.5, 70.1, 70).kgPerWeek).toBeCloseTo(-0.125)
    expect(pace(0.15, 79.5, 80)).toMatchObject({ kgPerWeek: 0.075, easing: true })
  })
  it('becomes holding once the goal weight is reached', () => {
    expect(pace(-0.5, 70, 70)).toEqual({ kgPerWeek: 0, limited: false, easing: false, reached: true })
    expect(pace(0.15, 81, 80)).toMatchObject({ kgPerWeek: 0, reached: true })
    expect(pace(0, 81, 80)).toMatchObject({ kgPerWeek: 0, reached: false })
  })
})
