// What the self-hosted api does with a pushed profile (PUT /api/data and commitState in
// api/server.js), without the file system: which document to store, or which refusal to answer.
import crypto from 'node:crypto'
import { stampPut } from '../../api/sync-stamps.js'

const WID_KEEP = 50
const isEntry = x => !!x && typeof x === 'object' && !Array.isArray(x)

/** A stored document as a client gets it: without the server's own notes. */
export function forClient(doc) {
  if (!doc || typeof doc !== 'object') return doc
  const { _unstamped, _prior, ...rest } = doc
  return rest
}

/** Refuses a body that is no profile, and drops list entries that are none. Null when it is fine. */
export function badState(state) {
  if (!state || typeof state !== 'object') return 'state required'
  if (!Array.isArray(state) && !Object.keys(state).some(k => k !== '_rev' && k !== '_ts')) return 'state required'
  const list = v => v == null || Array.isArray(v)
  if (Array.isArray(state) || !list(state.workouts) || !list(state.routines)) return 'invalid state'
  for (const k of ['workouts', 'routines']) if (Array.isArray(state[k])) state[k] = state[k].filter(isEntry)
  return null
}

/** Half an emoji or a NUL in a note is refused by the database, and would hold up every save after it. */
export function storable(x) {
  if (typeof x === 'string') return x.toWellFormed().replaceAll('\0', '')
  if (Array.isArray(x)) return x.map(storable)
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [storable(k), storable(v)]))
  return x
}

/** Whether another device wrote since this one last read. */
export const isConflict = (cur, { baseRev, baseWid }) => baseRev != null && (
  baseRev !== (cur?._rev || 0) || (typeof baseWid === 'string' && !!cur?._wid && baseWid !== cur._wid))

/** The document to store over `cur`, and the answer to the client. `state` is changed in place. */
export function nextState(cur, state, { baseRev = null, stamped = false } = {}) {
  const curRev = cur?._rev || 0
  delete state.active   // a running workout stays on its device
  if ((Number(cur?.resetAt) || 0) > (Number(state.resetAt) || 0)) {
    state.resetAt = cur.resetAt
    if (isEntry(cur.resetIds)) state.resetIds = cur.resetIds
    else delete state.resetIds
  }
  const report = {}
  stampPut(cur, state, { overRead: baseRev != null && baseRev === curRev, stamped, report })
  state._rev = curRev + (report.changed ? 2 : 1)
  state._wids = [...(Array.isArray(cur?._wids) ? cur._wids : []), ...(cur?._wid ? [cur._wid] : [])]
    .filter(x => typeof x === 'string').slice(-WID_KEEP)
  state._wid = crypto.randomBytes(8).toString('hex')
  return { doc: state, body: { ok: true, ts: state._ts || null, rev: curRev + 1, wid: state._wid } }
}
