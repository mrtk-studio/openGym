// openNutrition's own tests (tests/unit/expenditure.test.ts, commit 35d65c8), then this app's changes.
import { describe, expect, it } from 'vitest'
import { consecutiveDays, estimateExpenditure, proposeTargets, splitAt, trendWeights } from './expenditure.ts'
import type { ExpDay } from './expenditure.ts'

// a small seeded random number generator, so the simulated person is the same on every run
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

/** Someone with a true expenditure, eating around `eat`, weighing in with water noise, logging some days. */
function simulate(o: { days: number; trueTdee: number; eat: number; startKg: number; logShare: number; weighShare: number; noiseKg: number; seed: number }): ExpDay[] {
  const r = rng(o.seed)
  let kg = o.startKg
  const out: ExpDay[] = []
  for (let i = 0; i < o.days; i++) {
    const intake = o.eat + (r() - 0.5) * 600
    kg += (intake - o.trueTdee) / 7700
    const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)
    out.push({ date, intake: r() < o.logShare ? intake : undefined, weightKg: r() < o.weighShare ? kg + (r() - 0.5) * 2 * o.noiseKg : undefined })
  }
  return out
}

describe('trend weight', () => {
  it('smooths day-to-day water and clamps a single wild weigh-in', () => {
    const t = trendWeights([{ date: 'a', weightKg: 80 }, { date: 'b', weightKg: 81 }, { date: 'c', weightKg: 95 }])
    expect(t[1]).toBeCloseTo(80.1, 5)
    expect(t[2]!).toBeLessThan(80.4) // +14 kg is clamped to +2.5 %, then 10 % of that
  })
  it('carries the trend over days without a weigh-in', () => {
    expect(trendWeights([{ date: 'a' }, { date: 'b', weightKg: 70 }, { date: 'c' }])).toEqual([null, 70, 70])
  })
})

describe('adaptive expenditure', () => {
  it('finds the real burn from a wrong starting guess within ~150 kcal in 8 weeks', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const days = simulate({ days: 56, trueTdee: 2600, eat: 2100, startKg: 85, logShare: 0.8, weighShare: 0.7, noiseKg: 0.8, seed })
      const r = estimateExpenditure(days, 2150)
      expect(Math.abs(r.tdee - 2600)).toBeLessThan(150)
      expect(r.confidence).toBeGreaterThan(0.5)
    }
  })
  it('says what the window alone points to, so the explanation can show the gap to a young estimate', () => {
    const days = simulate({ days: 21, trueTdee: 1500, eat: 1500, startKg: 68, logShare: 1, weighShare: 1, noiseKg: 0.2, seed: 4 })
    const r = estimateExpenditure(days, 2200)
    expect(r.basis).not.toBeNull()
    expect(Math.abs(r.basis!.observed - 1500)).toBeLessThan(250)
    expect(r.tdee).toBeGreaterThan(r.basis!.observed + 200) // the estimate is still on its way down
  })
  it('also works for a bulk', () => {
    const days = simulate({ days: 56, trueTdee: 2800, eat: 3100, startKg: 75, logShare: 0.85, weighShare: 0.8, noiseKg: 0.6, seed: 9 })
    expect(Math.abs(estimateExpenditure(days, 3200).tdee - 2800)).toBeLessThan(150)
  })
  it('stays calm: once settled it moves only a little from day to day', () => {
    const days = simulate({ days: 70, trueTdee: 2500, eat: 2500, startKg: 80, logShare: 0.9, weighShare: 0.9, noiseKg: 1, seed: 7 })
    const pts = estimateExpenditure(days, 2500).points.slice(35)
    const maxStep = Math.max(...pts.slice(1).map((p, i) => Math.abs(p.tdee - pts[i]!.tdee)))
    expect(maxStep).toBeLessThanOrEqual(26) // the 1 % cap
  })
  it('keeps the starting guess without enough logged days or weigh-ins', () => {
    const sparse = simulate({ days: 30, trueTdee: 2600, eat: 2000, startKg: 85, logShare: 0.3, weighShare: 0.7, noiseKg: 0.5, seed: 3 })
    const r = estimateExpenditure(sparse, 2300)
    expect(r.tdee).toBe(2300)
    expect(r.basis).toBeNull()
    const noWeight = simulate({ days: 30, trueTdee: 2600, eat: 2000, startKg: 85, logShare: 1, weighShare: 0, noiseKg: 0, seed: 3 })
    expect(estimateExpenditure(noWeight, 2300).tdee).toBe(2300)
  })
  it('walks consecutive days from a sparse map', () => {
    const d = consecutiveDays('2026-02-27', '2026-03-02', new Map([['2026-03-01', { weightKg: 80 }]]))
    expect(d.map((x) => x.date)).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02'])
    expect(d[2]!.weightKg).toBe(80)
  })
})

describe('check-in proposal', () => {
  const open = { protein: null, carbs: null, fat: null }
  it('moves halfway to expenditure plus the pace, keeps protein, carbs take the rest', () => {
    const p = proposeTargets({ tdee: 2800, kgPerWeek: -0.5, current: { kcal: 2000, protein: 170, carbs: 170, fat: 70 }, floor: 1500 })
    expect(p.raw).toBe(2250) // 2800 - 550
    expect(p).toMatchObject({ kcal: 2130, protein: 170, fat: 70, steady: false }) // halfway from 2000
    expect(p.carbs).toBe(Math.round((2130 - 680 - 630) / 4 / 5) * 5)
  })
  it('changes nothing for less than 50 kcal, and never goes below the floor', () => {
    const current = { kcal: 2500, protein: 163, carbs: 211, fat: 77 }
    expect(proposeTargets({ tdee: 2520, kgPerWeek: 0, current, floor: 1500 })).toMatchObject({ ...current, steady: true })
    expect(proposeTargets({ tdee: 1600, kgPerWeek: -0.75, current: { kcal: 1520, ...open }, floor: 1500 }).kcal).toBeGreaterThanOrEqual(1500)
    expect(proposeTargets({ tdee: 1600, kgPerWeek: -0.75, current: { kcal: 1480, ...open }, floor: 1500 })).toMatchObject({ kcal: 1500, steady: false })
  })
  it('leaves open what the person left open', () => {
    expect(proposeTargets({ tdee: 2800, kgPerWeek: -0.5, current: { kcal: 2000, ...open }, floor: 1500 })).toMatchObject({ kcal: 2130, ...open })
    expect(splitAt(2000, { protein: 150, carbs: null, fat: 60 })).toEqual({ protein: 150, carbs: null, fat: 60 })
  })
  it('fat gives way first, then protein, when the energy is too small for them', () => {
    const p = splitAt(1200, { protein: 280, carbs: 100, fat: 90 })
    expect(p.protein! * 4 + p.fat! * 9).toBeLessThanOrEqual(1200)
    expect(p).toMatchObject({ protein: 280, fat: 5, carbs: 10 })
    expect(splitAt(1000, { protein: 280, carbs: 100, fat: 90 })).toEqual({ protein: 250, carbs: 0, fat: 0 })
  })
})
