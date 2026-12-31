// The food diary on this device and in step with the server (docs/FORK_ARCHITECTURE.md, "Food
// diary"). A change shows at once, is stored on the device, and is sent when the server can be
// reached. Copies are joined, never replaced (doc.ts), so it does not matter which of two devices,
// or of two tabs, comes first.
//
// Nothing here runs until something asks for the diary: with food switched off no request is made.
import { create } from 'zustand'
import { cleanDocs, emptyDoc, isGone, mergeDoc, pruneDoc, sameDoc } from './doc.ts'
import { idbBackend, memoryBackend } from './idb.ts'
import type { Backend, Stored } from './idb.ts'
import type { FoodDoc, FoodDocs } from './types.ts'

/** Whose diary it is while nobody is signed in. */
export const GUEST = 'guest'
/** Documents asked for at a time: a hosted answer may be 4.5 MB at most. */
const BATCH = 6

export interface Session {
  owner: string
  /** When this profile was last reset; 0 for never. */
  resetAt: number
  /** The profile on this device is not settled yet (a sign-in still asks what to do with it). */
  held: boolean
}
interface Deps {
  backend?: Backend
  api: (path: string, opts?: { method?: string; body?: string }) => Promise<any>
  session: () => Session
  /** How long to wait for the next change before sending, in ms. */
  delay?: number
}
export interface FoodState {
  /** The diary has been read from this device. */
  ready: boolean
  docs: FoodDocs
  /** The device refused to store a change: it lasts only until the app is closed or sent. */
  unsaved: boolean
}

export function createFoodStore({ backend: given, api, session, delay = 1200 }: Deps) {
  const use = create<FoodState>()(() => ({ ready: false, docs: {}, unsaved: false }))
  let backend: Backend | null = given ?? null
  let owner: string | null = null
  // What is on the device, as last seen. `docs` in the state may be a moment ahead of it.
  let recs = new Map<string, Stored>()
  let unsupported = false
  let timer: ReturnType<typeof setTimeout> | null = null
  // Everything that touches the records takes its turn.
  let queue: Promise<unknown> = Promise.resolve()
  const turn = <T,>(fn: () => Promise<T>): Promise<T> => {
    const p = queue.then(fn)
    queue = p.catch(() => {})
    return p
  }

  async function disk(): Promise<Backend> {
    if (backend) return backend
    const idb = idbBackend()
    return (backend = await idb.open() ? idb : memoryBackend())
  }
  const resetAt = () => { const s = session(); return s.held || s.owner !== owner ? 0 : s.resetAt }

  function show(id: string, doc: FoodDoc) {
    const { docs } = use.getState()
    const next = docs[id] ? mergeDoc(docs[id], doc) : doc
    if (!docs[id] || !sameDoc(docs[id], next)) use.setState({ docs: { ...docs, [id]: next } })
  }

  /** Changes one record on the device, with whatever another tab wrote meanwhile. */
  async function write(who: string, id: string, fn: (now: Stored) => Stored) {
    const none = (): Stored => ({ owner: who, id, rev: 0, dirty: false, doc: emptyDoc() })
    let next: Stored | null = null
    try { await (await disk()).update(who, id, now => (next = fn(now ?? none()))) }
    catch {
      // Private browsing, or no room: goes on in memory, and is still sent.
      next = fn(recs.get(id) ?? none())
      if (who === owner) use.setState({ unsaved: true })
    }
    if (who === owner && next) { recs.set(id, next); show(id, (next as Stored).doc) }
  }
  const joined = (id: string, doc: FoodDoc) => write(owner!, id, now => {
    const all = mergeDoc(now.doc, doc)
    return { ...now, doc: all, dirty: now.dirty || !sameDoc(all, now.doc) }
  })

  async function load(who: string) {
    owner = who
    recs = new Map()
    use.setState({ ready: false, docs: {} })
    for (const r of await (await disk()).all(who).catch(() => [])) recs.set(r.id, r)
    use.setState({ ready: true, docs: Object.fromEntries([...recs].map(([id, r]) => [id, r.doc])) })
    await prune()
  }

  async function prune() {
    const at = resetAt()
    if (!at) return
    for (const r of [...recs.values()]) {
      if (pruneDoc(r.doc, at) === r.doc) continue
      await write(owner!, r.id, now => ({ ...now, doc: pruneDoc(now.doc, at), dirty: true }))
      const { docs } = use.getState()
      use.setState({ docs: { ...docs, [r.id]: pruneDoc(docs[r.id] ?? emptyDoc(), at) } })
    }
  }

  /** Joins what the server holds into this device's copy. */
  const take = (who: string, id: string, rev: number, theirs: FoodDoc) => write(who, id, now => {
    const at = resetAt()
    const all = mergeDoc(now.doc, theirs), kept = at ? pruneDoc(all, at) : all
    return { ...now, rev, doc: kept, dirty: !sameDoc(kept, theirs) }
  })

  async function push(who: string, id: string) {
    for (let i = 0; i < 4 && owner === who; i++) {
      const r = recs.get(id)
      if (!r?.dirty) return
      try {
        const { rev } = await api('/api/food', { method: 'PUT', body: JSON.stringify({ id, over: r.rev, doc: r.doc }) })
        // Changed again while it was on its way: that part is still to be sent.
        return await write(who, id, now => ({ ...now, rev, dirty: !sameDoc(now.doc, r.doc) }))
      } catch (e: any) {
        if (e?.status !== 409 || !e.data) throw e
        await take(who, id, e.data.rev || 0, cleanDocs({ [id]: e.data.doc })[id] ?? emptyDoc())
      }
    }
  }

  async function sync() {
    const who = owner
    if (!who || who === GUEST || unsupported || session().owner !== who || session().held) return
    try {
      // Another tab of this browser may have saved or sent something.
      for (const r of await (await disk()).all(who).catch(() => [])) {
        if (owner !== who) return
        recs.set(r.id, use.getState().unsaved ? { ...r, doc: mergeDoc(r.doc, recs.get(r.id)?.doc ?? r.doc), dirty: r.dirty || !!recs.get(r.id)?.dirty } : r)
        show(r.id, r.doc)
      }
      const revs: Record<string, number> = (await api('/api/food'))?.docs ?? {}
      const stale = Object.keys(revs).filter(id => recs.get(id)?.rev !== revs[id])
      for (let i = 0; i < stale.length; i += BATCH) {
        const { docs } = await api('/api/food?ids=' + stale.slice(i, i + BATCH).join(','))
        const clean = cleanDocs(Object.fromEntries(Object.entries(docs ?? {}).map(([id, x]: [string, any]) => [id, x?.doc])))
        for (const [id, doc] of Object.entries(clean)) { if (owner !== who) return; await take(who, id, docs[id].rev, doc) }
      }
      // Gone from the server (its data went back in time, or was lost): this copy is sent again.
      for (const r of [...recs.values()]) if (r.rev && !(r.id in revs)) await take(who, r.id, 0, emptyDoc())
      for (const id of [...recs.keys()]) await push(who, id)
    } catch (e: any) {
      if (e?.status === 404) unsupported = true
      // Anything else (offline, signed out, busy): it stays to be sent, and the next look tries again.
    }
  }

  const later = () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => { timer = null; void turn(sync) }, delay)
  }

  /** The profile changed: another account, a reset, a sign-in that has settled. */
  const follow = () => turn(async () => {
    if (owner === null) return
    const s = session()
    if (s.owner !== owner) { unsupported = false; await load(s.owner) } else await prune()
  })
  const open = () => turn(async () => { if (owner !== session().owner) await load(session().owner) })

  return {
    use,
    open,
    follow,
    isOpen: () => owner !== null,
    /** Changes a document: shown now, stored and sent after. */
    edit(id: string, fn: (doc: FoodDoc) => FoodDoc) {
      const who = owner
      if (who === null) return
      const { docs } = use.getState()
      const next = fn(docs[id] ?? emptyDoc())
      use.setState({ docs: { ...docs, [id]: next } })
      void turn(async () => { if (owner === who) await joined(id, next) })
      later()
    },
    /** Sends and fetches now. */
    flush: () => open().then(() => turn(sync)),
    /** How many documents hold something the server does not. */
    unsent: () => (owner === null || owner === GUEST || unsupported ? 0 : [...recs.values()].filter(r => r.dirty).length),
    /** The device's copy goes with the account's session, except what was never sent: that waits for it. */
    signedOut: (who: string) => turn(async () => {
      const d = await disk()
      await d.remove(who, (await d.all(who)).filter(r => !r.dirty).map(r => r.id))
    }).catch(() => {}),
    /** Everything of an account on this device, sent or not. */
    forget: (who: string) => turn(async () => {
      const d = await disk()
      await d.remove(who, (await d.all(who)).map(r => r.id))
      if (who === owner) await load(who)
    }).catch(() => {}),
    /** How many things a guest noted on this device. */
    guestCount: () => turn(async () => (await (await disk()).all(GUEST))
      .reduce((n, r) => n + Object.values(r.doc.items).filter(x => !isGone(x)).length, 0)).catch(() => 0),
    /** What a guest noted becomes the signed-in account's. */
    adoptGuest: () => turn(async () => {
      const s = session()
      if (s.owner === GUEST) return
      if (owner !== s.owner) await load(s.owner)
      const d = await disk(), theirs = await d.all(GUEST)
      for (const r of theirs) await joined(r.id, r.doc)
      await d.remove(GUEST, theirs.map(r => r.id))
      later()
    }).catch(() => {}),
    /** Every document, for a backup; null when there is no diary. */
    exported: () => turn(async (): Promise<FoodDocs | null> => {
      const who = session().owner
      const docs = who === owner ? use.getState().docs : Object.fromEntries((await (await disk()).all(who)).map(r => [r.id, r.doc]))
      const kept = Object.entries(docs).filter(([, d]) => Object.values(d.items).some(x => !isGone(x)))
      return kept.length ? Object.fromEntries(kept) : null
    }).catch(() => null),
    /** A backup's diary: joined with this one, or in its place. Either way what it holds is back. */
    restore: (docs: FoodDocs, { replace }: { replace: boolean }) => open().then(() => turn(async () => {
      const mine = use.getState().docs
      for (const id of new Set([...Object.keys(docs), ...(replace ? Object.keys(mine) : [])])) {
        const have = mine[id] ?? emptyDoc(), items = { ...have.items }
        const now = (item?: { t: number }) => Math.max(Date.now(), (item?.t ?? 0) + 1)
        if (replace) for (const [k, x] of Object.entries(items)) if (!isGone(x)) items[k] = { t: now(x), gone: true }
        for (const [k, x] of Object.entries(docs[id]?.items ?? {})) {
          if (isGone(x)) continue
          const was = have.items[k]
          if (replace || !was || isGone(was)) items[k] = { ...x, t: now(was) }
        }
        await joined(id, { items })
      }
      later()
    })),
  }
}
export type FoodStore = ReturnType<typeof createFoodStore>
