// Search over the foods used before and the Canadian file together.
import { search, searchable } from './catalogue.ts'
import type { Searchable } from './catalogue.ts'
import { codeOf } from './kept.ts'
import { keyOf } from './diary.ts'
import type { Food, SavedItem } from './types.ts'

const byRef = new WeakMap<Searchable[], Map<string, Searchable>>()
function indexOf(list: Searchable[]) {
  let map = byRef.get(list)
  if (!map) byRef.set(list, map = new Map(list.map(x => [x.food.ref, x])))
  return map
}
const sameUnit = (a: { en: string; g: number }, b: { en: string; g: number }) => a.en === b.en && a.g === b.g

/** What the amount screen needs of a food that was logged or saved. Its own values stay. */
export function foodFor(item: SavedItem, list: Searchable[]): Food {
  const index = indexOf(list)
  const code = codeOf(item.ref)
  const known = (index.get(item.ref ?? '') ?? (code ? index.get('own:' + code) : undefined))?.food
  const units = known?.units ?? []
  const used = item.amount?.unit
  return {
    ...item, ref: item.ref ?? keyOf(item), ...(known?.ml && { ml: known.ml }),
    units: used && used.en !== 'ml' && !units.some(u => sameUnit(u, used)) ? [...units, used] : units,
    start: item.amount ?? known?.start ?? { q: 100 },
  }
}

/** A food eaten before is likely the one meant. */
const USED = 25

export function findFoods(query: string, list: Searchable[], uses: Map<string, SavedItem>, limit = 40): Food[] {
  const index = indexOf(list)
  const mine: Searchable[] = []
  for (const item of uses.values()) {
    const known = item.ref ? index.get(item.ref) : undefined
    if (known) mine.push({ food: { ...known.food, start: item.amount ?? known.food.start }, names: known.names, rank: known.rank + USED })
    else mine.push(searchable(foodFor(item, list), { rank: USED }))
  }
  const refs = new Set(mine.map(x => x.food.ref))
  return search(query, [...mine, ...list.filter(x => !refs.has(x.food.ref))], limit)
}
