// A review filled in on two phones at once: each answer is kept, and where both changed the same
// one, the last to save decides.
import type { ReviewDraft } from './types.ts'

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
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
