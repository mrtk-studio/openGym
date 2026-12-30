// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { detailFacts } from './sheets.jsx'
import { exOr } from './lib/exercises.js'

describe('the exercise detail facts', () => {
  it('a bench press works the chest, once, with its helpers and equipment beside it', () => {
    const f = detailFacts(exOr('0025'))
    expect(f.works).toEqual(['Chest'])
    expect(f.also).not.toContain('Chest')
    expect(f.equipment.map(x => x.toLowerCase())).toEqual(['barbell'])
  })

  it('never repeat a word across the catalogue, and keep at most three helpers', () => {
    for (const id of ['0025', '0030', '1254', '0001', '0043', '0032']) {
      const f = detailFacts(exOr(id))
      const all = [...f.works, ...f.also, ...f.equipment].map(x => x.toLowerCase())
      expect(new Set(all).size, id).toBe(all.length)
      expect(f.works.length, id).toBeGreaterThan(0)
      expect(f.also.length, id).toBeLessThanOrEqual(3)
    }
  })
})
