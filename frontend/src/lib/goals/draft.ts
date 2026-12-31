// A review filled in on two phones at once: each answer is kept, and where both changed the same
// one, the last to save decides.
import type { ReviewDraft } from './types.ts'

const inOrder = (_: string, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v)
/** The database gives the parts of a document back in an order of its own. */
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(a, inOrder) === JSON.stringify(b, inOrder)
function join<T>(base: Record<string, T>, mine: Record<string, T>, theirs: Record<string, T>): Record<string, T> {
  const out = { ...theirs }
  for (const [k, v] of Object.entries(mine)) if (!same(v, base[k]) || !(k in theirs)) out[k] = v
  return out
}
/** `base` is what both started from. The page is the one on this screen. */
export const mergeDraft = (base: ReviewDraft, mine: ReviewDraft, theirs: ReviewDraft): ReviewDraft => ({
  page: mine.page,
  results: join(base.results, mine.results, theirs.results),
  items: join(base.items, mine.items, theirs.items),
  actions: join(base.actions, mine.actions, theirs.actions)
})
