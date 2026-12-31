import { beforeAll, describe, expect, it } from 'vitest'
import { loadCatalogue, search } from './catalogue.ts'
import type { Searchable } from './catalogue.ts'

let all: Searchable[]
beforeAll(async () => { all = await loadCatalogue() })
const top = (q: string, n = 5) => search(q, all, n)
const names = (q: string, n = 5) => top(q, n).map(f => f.name)

describe('the Canadian food file', () => {
  it('has every food in both languages with its four main values', () => {
    expect(all.length).toBeGreaterThan(5900)
    for (const { food } of all) {
      expect(food.name && food.nameFr).toBeTruthy()
      for (const n of ['kcal', 'protein', 'carbs', 'fat'] as const) expect(food.v[n]).not.toBeNull()
    }
  })
  it('keeps a value nobody measured unknown', () => {
    expect(all.some(s => s.food.v.sugar === null)).toBe(true)
  })
  it('starts at a piece, a cup of a drink, or 100 g', () => {
    expect(top('banana')[0]!.start).toMatchObject({ q: 1, unit: { en: '1 medium', g: 118 } })
    expect(top('milk 2%')[0]!.start).toMatchObject({ q: 1, unit: { en: '250 ml' } })
    expect(top('chicken ground')[0]!.start).toEqual({ q: 100 })
  })
})

describe('food search', () => {
  // docs: "cheddar", "poulet" and "pâtes" find the plain food in the first five.
  it.each([
    ['cheddar', 'Cheese, cheddar, mild'], ['poulet', 'Chicken, broiler, breast, meat, roasted'], ['pâtes', 'Pasta (macaroni, spaghetti), enriched, cooked'],
    ['chicken breast', 'Chicken, broiler, breast, meat, roasted'], ['eggs', 'Egg, chicken, whole, fresh or frozen, raw'], ['oeuf', 'Egg, chicken, whole, fresh or frozen, raw'],
    ['œuf', 'Egg, chicken, whole, fresh or frozen, raw'], ['apple', 'Apple, raw, with skin'], ['pommes', 'Apple, raw, with skin'], ['bananes', 'Banana, raw'],
    ['lait', 'Milk, fluid, partly skimmed, 2% M.F.'], ['milk', 'Milk, fluid, partly skimmed, 2% M.F.'], ['rice', 'Grains, rice, white, long-grain, regular, cooked'],
    ['riz', 'Grains, rice, white, long-grain, regular, cooked'], ['bread', 'Bread, whole wheat, commercial'], ['pain', 'Bread, whole wheat, commercial'],
    ['yogurt', 'Yogourt (yogurt), Greek style, 2% M.F., plain'], ['greek yogurt', 'Yogourt (yogurt), Greek style, 2% M.F., plain'], ['café', 'Coffee, brewed, prepared with tap water'],
    ['patate', 'Potato, flesh, baked'], ['pomme de terre', 'Potato, flesh, baked'], ['saumon', 'Fish, salmon, atlantic, farmed, baked or broiled'],
    ['boeuf haché', 'Beef, ground, lean, broiled'], ['ground beef', 'Beef, ground, lean, broiled'], ['oatmeal', 'Cereal, hot, oats (oatmeal), large flakes, dry, Quaker'],
    ['peanut butter', 'Peanut butter, natural'], ['beurre', 'Butter, regular'], ['bacon', 'Pork, cured, bacon, cooked, pan-fried'], ['poutine', 'Poutine'],
  ])('finds the plain food for %s', (q, want) => { expect(names(q)).toContain(want) })

  it('ignores case and accents, and searches both languages at once', () => {
    expect(names('PATES')).toEqual(names('pâtes'))
    expect(names('Café')).toEqual(names('cafe'))
  })
  it('finds a word while it is still being typed', () => {
    expect(names('chedd')).toContain('Cheese, cheddar, mild')
  })
  it('needs every word', () => {
    expect(top('banana zzzz')).toEqual([])
    expect(top('   ')).toEqual([])
  })
  it('is quick enough to run on every key', () => {
    const t = performance.now()
    for (const q of ['c', 'ch', 'chi', 'chick', 'chicken']) search(q, all)
    expect((performance.now() - t) / 5).toBeLessThan(120)
  })
})

it('never starts a food at a whole pie or loaf, and still offers it', () => {
  expect(all.filter(x => (x.food.start.unit?.g ?? 0) > 400 && x.food.start.unit?.en !== '250 ml').map(x => x.food.name)).toEqual([])
  const pie = all.find(x => x.food.name.startsWith('Pie, ') && x.food.units.some(u => u.g > 400))!.food
  expect(pie.start.q * (pie.start.unit?.g ?? 1)).toBeLessThanOrEqual(400)
})
