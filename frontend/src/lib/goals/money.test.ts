import { expect, it } from 'vitest'
import { parseMoney } from './money.ts'

it('reads amounts as people here type them', () => {
  expect(['7,400', '7 400', '7400,50', '$7,400', '$ 7400', '7 400 $'].map(parseMoney)).toEqual([7400, 7400, 7400.5, 7400, 7400, 7400])
  expect(['$7,400.50', '7 400,50', '7\u00a0400,50 $', '12,000.5'].map(parseMoney)).toEqual([7400.5, 7400.5, 7400.5, 12000.5])
  expect(['', 'abc', '-5', '1/2', '1e9'].map(parseMoney)).toEqual([null, null, null, null, null])
})
