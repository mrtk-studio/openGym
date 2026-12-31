// Writing the diary. Everything here shows at once, is stored and sent behind, and gives back its undo.
import { uid } from '../format.js'
import { addWeighIn, dailyModeOf, editWeighIn, readingsOf, removeWeighIn, timeOf } from '../weigh-ins.js'
import { docIdOf, isGone, MAIN, put, remove } from './doc.ts'
import { food } from './live.ts'
import type { Logged, Saved } from './diary.ts'
import { sameFood } from './kept.ts'
import { checkInId, kept, reviewId, SETUP, targetId } from './plan.ts'
import type { Setup, StoredCheckIn, StoredReview, StoredTarget, Target } from './plan.ts'
import type { Entry, Food, KeptFood, MealId, SavedItem } from './types.ts'

type Undo = () => void
export const together = (...undo: Undo[]): Undo => () => undo.forEach(f => f())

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

/** Writes one item of `main` and gives back what was there before. */
function replace(id: string, item: object): Undo {
  const was = food.use.getState().docs[MAIN]?.items[id]
  store(MAIN, id, item)
  return () => { if (was && !isGone(was)) store(MAIN, id, was); else food.edit(MAIN, doc => remove(doc, id, Date.now())) }
}

/** From `day` on; null takes the target away. Earlier days keep theirs. */
export const setTarget = (day: string, target: Target | null): Undo =>
  replace(targetId(day), { kind: 'target', d: day, ...(target ?? { kcal: null, protein: null, carbs: null, fat: null }) } satisfies Omit<StoredTarget, 't'>)

export const saveSetup = (change: Partial<Omit<Setup, 'kind' | 't'>>): Undo =>
  replace(SETUP, { ...kept(food.use.getState().docs, SETUP), kind: 'setup', ...change })

/** What was decided at a check-in. `target` null leaves the target as it is. */
export function decide(day: string, status: StoredCheckIn['status'], burn: number, target: Target | null): Undo {
  const undo = replace(checkInId(day), { kind: 'checkin', d: day, status, burn, kcal: target?.kcal ?? null } satisfies Omit<StoredCheckIn, 't'>)
  return target ? together(setTarget(day, target), undo) : undo
}

/** What was decided on the Coach tab about the week that began on `from`. */
export const decideReview = (from: string, tip: string, status: StoredReview['status']): Undo =>
  replace(reviewId(from), { kind: 'review', d: from, tip, status } satisfies Omit<StoredReview, 't'>)

/** The weight given here becomes that day's: a reading that day already counts by is corrected. Gives back its undo, for the same kind of draft. */
export function weighToday(S: { bodyweight: { d: string; w: number }[] }, d: string, w: number): (S: object) => void {
  const readings = readingsOf(S.bodyweight.find(b => b.d === d))
  const mode = dailyModeOf(S)
  const was = mode === 'last' ? readings.at(-1) : mode === 'first' || readings.length === 1 ? readings[0] : undefined
  if (was) {
    const set = (S: object, w: number) => { editWeighIn(S, d, was.id, { w } as object) }
    set(S, w)
    return S => set(S, was.w)
  }
  const added = addWeighIn(S, { d, at: timeOf(Date.now()), w } as object)
  return S => { if (added) removeWeighIn(S, d, added.id) }
}
