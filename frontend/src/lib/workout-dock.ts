// The one button at the foot of the workout (Cards), and the row it is about. Both read the same
// nextOpenSet the keyboard and the watch use, so nothing about the order of sets is decided here.
import { modeOf, supersetUnits, unitOf } from './history.js'
import { nextOpenSet } from './workout-keys.js'

type Side = 'L' | 'R'
export type Entry = { id: string; target?: object; sets?: any[]; [k: string]: any }
/** A set opened by hand. Rows have no id, so it holds only while its exercise keeps its
    rows and the workout its exercises (`of`). */
export type Pick = { entryId: string; idx: number; i: number; rows: number; of: number }
export type Main =
  | { kind: 'complete'; idx: number; i: number; side: Side | null }
  | { kind: 'hold'; idx: number; i: number }
  | { kind: 'save' }
  | { kind: 'next'; idx: number }
  | { kind: 'finish' }

export function pickStands(entries: Entry[], cur: number, pick: Pick | null): boolean {
  const e = pick && entries?.[pick.idx]
  if (!pick || !e || e.id !== pick.entryId || e.sets?.length !== pick.rows || entries.length !== pick.of || !e.sets[pick.i]) return false
  return !!unitOf(supersetUnits(entries), cur)?.includes(pick.idx)
}

const nextSide = (row: any): Side | null => (row?.sides ? (row.sides.L?.done ? 'R' : 'L') : null)

/** The row whose controls are open: the one you tapped, else the next to do in this exercise. */
export function openRow(entries: Entry[], cur: number, pick: Pick | null): { idx: number; i: number; side: Side | null; picked: boolean } | null {
  if (pick && pickStands(entries, cur, pick)) return { idx: pick.idx, i: pick.i, side: nextSide(entries[pick.idx]!.sets![pick.i]), picked: true }
  const next: any = nextOpenSet(entries, cur)
  return next?.current ? { idx: next.idx, i: next.i, side: next.side ?? null, picked: false } : null
}

export function mainAction({ entries, cur, pick, backfill }: { entries: Entry[]; cur: number; pick: Pick | null; backfill: boolean }): Main | null {
  if (!entries?.length) return null
  const row = openRow(entries, cur, pick)
  if (row) {
    const e = entries[row.idx]!
    if (e.sets![row.i].done) return { kind: 'save' }
    // A past workout has no clock to run, so its holds are ticked like any other set.
    if (!backfill && modeOf({ ...(e.target || {}), id: e.id } as any) === 'time') return { kind: 'hold', idx: row.idx, i: row.i }
    return { kind: 'complete', idx: row.idx, i: row.i, side: row.side }
  }
  const next: any = nextOpenSet(entries, cur)
  return next ? { kind: 'next', idx: next.idx } : { kind: 'finish' }
}
