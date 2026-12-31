import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { cleanDocs, docIdOf, isGone, mergeDoc, pruneDoc, put, remove, sameDoc } from './doc.ts'
import type { FoodDoc, Item } from './types.ts'

const doc = (items: Record<string, Item>): FoodDoc => ({ items })
const it1 = (t: number, name: string) => ({ t, name } as Item)

describe('food documents', () => {
  it('names the month an entry belongs to', () => {
    expect(docIdOf('2026-12-31')).toBe('2026-12')
  })
  it('keeps what both sides added and the latest edit of the same entry', () => {
    const a = doc({ x: it1(5, 'new'), a: it1(1, 'a') }), b = doc({ x: it1(3, 'old'), b: it1(2, 'b') })
    expect(mergeDoc(a, b).items).toEqual({ x: it1(5, 'new'), a: it1(1, 'a'), b: it1(2, 'b') })
  })
  it('keeps a deletion against an older edit, and an edit made after it', () => {
    const gone = doc({ x: { t: 4, gone: true } })
    expect(isGone(mergeDoc(gone, doc({ x: it1(3, 'x') })).items.x)).toBe(true)
    expect(isGone(mergeDoc(gone, doc({ x: it1(5, 'x') })).items.x)).toBe(false)
    expect(isGone(mergeDoc(doc({ x: it1(4, 'x') }), gone).items.x)).toBe(true)
  })
  it('stamps an edit after the one it replaces, even with a clock that runs behind', () => {
    const d = put(doc({ x: it1(100, 'x') }), 'x', { name: 'y' } as never, 50)
    expect(d.items.x).toMatchObject({ name: 'y', t: 101 })
    expect(remove(d, 'x', 50).items.x).toEqual({ t: 102, gone: true })
  })
  it('does not change the document it was given', () => {
    const d = doc({ x: it1(1, 'x') })
    put(d, 'y', { name: 'y' } as never, 2); remove(d, 'x', 2)
    expect(d).toEqual(doc({ x: it1(1, 'x') }))
  })
  it('drops what a reset wiped and keeps what came after it', () => {
    expect(pruneDoc(doc({ a: it1(5, 'a'), b: it1(6, 'b') }), 5).items).toEqual({ b: it1(6, 'b') })
  })
  it('refuses a backup part that is no food and keeps the rest', () => {
    expect(cleanDocs({ '2026-12': { items: { a: it1(1, 'a'), b: 'x', c: { name: 'no time' } } }, '../x': { items: {} }, main: null }))
      .toEqual({ '2026-12': doc({ a: it1(1, 'a') }) })
    expect(cleanDocs(null)).toEqual({})
  })
  it('merges to the same document whatever the order', () => {
    const item = fc.oneof(fc.record({ t: fc.integer({ min: 1, max: 4 }), name: fc.string({ maxLength: 2 }) }), fc.record({ t: fc.integer({ min: 1, max: 4 }), gone: fc.constant(true as const) }))
    const d = fc.dictionary(fc.constantFrom('a', 'b', 'c'), item).map(items => doc(items as never))
    fc.assert(fc.property(d, d, d, (a, b, c) => {
      expect(sameDoc(mergeDoc(a, b), mergeDoc(b, a))).toBe(true)
      expect(sameDoc(mergeDoc(mergeDoc(a, b), c), mergeDoc(a, mergeDoc(b, c)))).toBe(true)
      expect(sameDoc(mergeDoc(a, a), a)).toBe(true)
    }))
  })
})
