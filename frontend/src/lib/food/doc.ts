// The documents of the food diary and how two copies of one become one. Every item carries the
// time of its last edit, a deletion too, so any two copies can be joined in any order: the later
// edit of an item wins and nothing one side alone holds is lost.
import type { FoodDoc, FoodDocs, Gone, Item } from './types.ts'

export const MAIN = 'main'
export const DOC_ID = /^(?:main|20\d\d-(?:0[1-9]|1[0-2]))$/
const ITEM_ID = /^[a-z0-9][\w:.-]{0,79}$/i

export const emptyDoc = (): FoodDoc => ({ items: {} })
export const docIdOf = (day: string) => day.slice(0, 7)
export const isGone = (x: Item | undefined): x is Gone => !!x && (x as Gone).gone === true
const isMap = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)

function later(a: Item, b: Item): Item {
  if (a.t !== b.t) return a.t > b.t ? a : b
  if (isGone(a) !== isGone(b)) return isGone(a) ? a : b
  // The same instant on two devices: any choice will do, as long as both make the same one.
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b
}

export function mergeDoc(a: FoodDoc, b: FoodDoc): FoodDoc {
  const items = { ...a.items }
  for (const [id, x] of Object.entries(b.items)) { const mine = items[id]; items[id] = mine ? later(mine, x) : x }
  return { items }
}

export function sameDoc(a: FoodDoc, b: FoodDoc): boolean {
  const ids = Object.keys(a.items)
  return ids.length === Object.keys(b.items).length &&
    ids.every(id => a.items[id] === b.items[id] || JSON.stringify(a.items[id]) === JSON.stringify(b.items[id]))
}

const stamp = (doc: FoodDoc, id: string, now: number) => Math.max(now, (doc.items[id]?.t ?? 0) + 1)

export function put(doc: FoodDoc, id: string, item: Omit<Item, 't'>, now: number): FoodDoc {
  return { items: { ...doc.items, [id]: { ...item, t: stamp(doc, id, now) } as Item } }
}
export function remove(doc: FoodDoc, id: string, now: number): FoodDoc {
  return { items: { ...doc.items, [id]: { t: stamp(doc, id, now), gone: true } } }
}

/** Without what "Reset everything" wiped: everything last touched up to that moment. */
export function pruneDoc(doc: FoodDoc, resetAt: number): FoodDoc {
  const kept = Object.entries(doc.items).filter(([, x]) => x.t > resetAt)
  return kept.length === Object.keys(doc.items).length ? doc : { items: Object.fromEntries(kept) }
}

/** Documents from a backup or an answer: only what has the right shape. */
export function cleanDocs(raw: unknown): FoodDocs {
  const out: FoodDocs = {}
  for (const [id, doc] of Object.entries(isMap(raw) ? raw : {})) {
    if (!DOC_ID.test(id) || !isMap(doc) || !isMap(doc.items)) continue
    out[id] = { items: Object.fromEntries(Object.entries(doc.items).filter(([k, x]) => ITEM_ID.test(k) && isMap(x) && Number.isFinite(x.t))) as FoodDoc['items'] }
  }
  return out
}
