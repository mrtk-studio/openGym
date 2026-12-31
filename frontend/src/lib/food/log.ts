// Writing the diary. Everything here shows at once, is stored and sent behind, and gives back its undo.
import { uid } from '../format.js'
import { docIdOf, MAIN, put, remove } from './doc.ts'
import { food } from './live.ts'
import type { Logged, Saved } from './diary.ts'
import { sameFood } from './kept.ts'
import type { Entry, Food, KeptFood, MealId, SavedItem } from './types.ts'

type Undo = () => void

/** When each food was logged is its place in the day, so no two get the same instant. */
let last = 0
function moments(n: number) {
  const first = Math.max(Date.now(), last + 1)
  last = first + n - 1
  return first
}

const store = (docId: string, id: string, item: object) => food.edit(docId, doc => put(doc, id, item, Date.now()))

/** `meal`: one for all, or one for each. */
export function addFoods(day: string, meal: MealId | MealId[], foods: SavedItem[]): Undo {
  const docId = docIdOf(day)
  const at = moments(foods.length)
  const ids = foods.map(() => uid())
  food.edit(docId, doc => foods.reduce((doc, f, i) =>
    put(doc, ids[i]!, { ...f, d: day, meal: Array.isArray(meal) ? meal[i]! : meal, at: at + i } satisfies Omit<Entry, 't'>, Date.now()), doc))
  return () => food.edit(docId, doc => ids.reduce((doc, id) => remove(doc, id, Date.now()), doc))
}

export function changeEntry({ id, entry }: Logged, change: Partial<Pick<Entry, 'amount' | 'meal' | 'v' | 'name'>>): Undo {
  const docId = docIdOf(entry.d)
  store(docId, id, { ...entry, ...change })
  return () => store(docId, id, entry)
}

export function deleteEntry({ id, entry }: Logged): Undo {
  const docId = docIdOf(entry.d)
  food.edit(docId, doc => remove(doc, id, Date.now()))
  return () => store(docId, id, entry)
}

/** Keeps a food of this person's, so search, a scan and another device find it again, offline too. */
export function keepFood({ start: _start, ...f }: Food) {
  if (sameFood(food.use.getState().docs[MAIN]?.items[f.ref], f)) return
  store(MAIN, f.ref, { kind: 'food', ...f } satisfies Omit<KeptFood, 't'>)
}

export const saveMeal = (name: string, items: SavedItem[], id = uid()) => store(MAIN, id, { kind: 'meal', name, items })

export function deleteMeal({ id, meal }: Saved): Undo {
  food.edit(MAIN, doc => remove(doc, id, Date.now()))
  return () => store(MAIN, id, meal)
}
