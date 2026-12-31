import { describe, expect, it } from 'vitest'
import { foodsOf } from './catalogue.ts'
import type { CnfFile } from './catalogue.ts'
import file from './cnf.json'
import { findFoods, foodFor } from './find.ts'
import type { SavedItem } from './types.ts'

const list = foodsOf(file as unknown as CnfFile)
const some = list.find(x => x.food.name.startsWith('Cheese, cheddar'))!.food
const v = some.v
const uses = (...items: SavedItem[]) => new Map(items.map(i => [i.ref ?? 'quick:' + i.name.toLowerCase(), i]))

describe('search over everything known', () => {
  it('finds a quick entry used before, first', () => {
    expect(findFoods('pho', list, uses({ src: 'quick', name: 'Pho at Lien', v }))[0]).toMatchObject({ name: 'Pho at Lien', src: 'quick' })
  })
  it('puts a food used before above its neighbours, once, with the amount used last', () => {
    const late = findFoods('cheddar', list, new Map())
    const other = late[4]!
    const found = findFoods('cheddar', list, uses({ src: 'cnf', ref: other.ref, name: 'old name', v, amount: { q: 42 } }))
    expect(found[0]!.ref).toBe(other.ref)
    expect(found[0]!.start).toEqual({ q: 42 })
    expect(found.filter(f => f.ref === other.ref)).toHaveLength(1)
  })
  it('works on what was used before while the file is not there yet', () => {
    expect(findFoods('cheddar', [], uses({ src: 'cnf', ref: some.ref, name: some.name, nameFr: some.nameFr, v, amount: { q: 30 } })).map(f => f.ref)).toEqual([some.ref])
  })
})

describe('a food behind an entry', () => {
  it('has every measure of the file, and the one it was logged with even if the file lost it', () => {
    const gone = { en: '1 old wheel', g: 900 }
    const f = foodFor({ src: 'cnf', ref: some.ref, name: 'x', v: { ...v, kcal: 1 }, amount: { q: 1, unit: gone } }, list)
    expect(f.units).toEqual([...some.units, gone])
    expect(f.v.kcal).toBe(1)   // an entry keeps its own values
  })
  it('of an unknown one is what the entry kept', () => {
    expect(foodFor({ src: 'quick', name: 'Pho', v }, list)).toMatchObject({ name: 'Pho', units: [] })
  })
})
