// Goals on this device: a copy to look at, and the way to change something. Changes need a
// connection, so there is nothing to join and nothing waiting to be sent.
import { create } from 'zustand'
import { api } from '../api.js'
import { todayISO } from '../format.js'
import { t } from '../i18n.js'
import { isOn, moduleBuilt } from '../modules.js'
import type { Command, World } from './types.ts'

export type NewCommand = Command extends infer C ? (C extends Command ? Omit<C, 'id' | 'today'> : never) : never
/** 'offline': it may have been saved, and can be tried again. 'changed': the newest version is shown now.
    'before': the try before this one was saved after all, so this one was not sent. */
export type Sent = 'ok' | 'offline' | 'changed' | 'refused' | 'before'
export interface GoalsState {
  /** There is something to show: the copy from last time, or the server's. */
  ready: boolean
  world: World | null
  me: string | null
  /** When the copy is from, in ms. */
  asOf: number | null
  offline: boolean
  /** The Goals screen was opened on this device. */
  opened: boolean
}
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
interface Deps {
  api: (path: string, opts?: { method?: string; body?: string }) => Promise<unknown>
  session: () => { user: string | null; on: boolean }
  storage: () => Store
  now?: () => number
}

const PREFIX = 'gym_goals:'
/** Coming back asks the server at most this often. */
const LOOK_MS = 15000
const EMPTY: GoalsState = { ready: false, world: null, me: null, asOf: null, offline: false, opened: false }

/** Goals are nobody's training data: a reset or an imported backup leaves them, and its question says so. */
export const goalsStay = (user: unknown) => (user && moduleBuilt('goals') ? ' ' + t('Your goals stay.') : '')

export const newId = () => {
  if (crypto.randomUUID) return crypto.randomUUID()
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
}
const isWorld = (x: unknown): x is World => {
  const w = x as World | null
  return !!w && typeof w === 'object' && [w.goals, w.reviews, w.people].every(Array.isArray)
}

export function createGoals({ api: call, session, storage, now = () => Date.now() }: Deps) {
  const use = create<GoalsState>(() => EMPTY)
  let owner: string | null = null
  let looked = -Infinity
  // Requests in the order they were made, so that an older answer never replaces a newer one.
  let asked = 0, shown = 0
  /** What may or may not have been saved, by what it was. */
  const unsure = new Map<string, { id: string; cmd: NewCommand }>()

  const save = () => {
    const { world, me, asOf, opened } = use.getState()
    try { storage().setItem(PREFIX + owner, JSON.stringify({ world, me, asOf, opened })) } catch { /* full or blocked: only the copy is lost */ }
  }
  /** Drops every copy but the one of the person who is signed in. */
  const clean = () => {
    try {
      const s = storage()
      for (const k of Array.from({ length: s.length }, (_, i) => s.key(i))) if (k?.startsWith(PREFIX) && k !== PREFIX + owner) s.removeItem(k)
    } catch { /* blocked */ }
  }
  /** Goes along with who is signed in. */
  function follow() {
    const { user } = session()
    if (user === owner) return
    owner = user; looked = -Infinity; shown = asked; unsure.clear()
    clean()
    let kept: Partial<GoalsState> = {}
    try { kept = (user && JSON.parse(storage().getItem(PREFIX + user) || '{}')) || {} } catch { /* damaged or blocked */ }
    const world = isWorld(kept.world) ? kept.world : null
    use.setState({ ...EMPTY, opened: kept.opened === true, ...(world ? { ready: true, world, me: user, asOf: Number(kept.asOf) || null } : {}) })
  }
  const mayAsk = () => { follow(); return !!owner && session().on }
  /** Shows an answer, unless it is for somebody else by now or older than what is shown. */
  function take(answer: unknown, who: string | null, turn: number) {
    if (who !== owner || turn < shown || !isWorld(answer)) return
    shown = turn
    const { household, people, goals, reviews } = answer
    use.setState({ ready: true, world: { household, people, goals, reviews }, me: who, asOf: now(), offline: false })
    save()
  }

  async function look(always = false): Promise<void> {
    if (!mayAsk() || (!always && now() - looked < LOOK_MS)) return
    looked = now()
    const who = owner, turn = ++asked
    try { take(await call('/api/goals'), who, turn) }
    catch { if (who === owner && turn > shown) use.setState({ offline: true }) }
  }

  async function send(cmd: NewCommand): Promise<Sent> {
    if (!mayAsk()) return 'refused'
    const who = owner, what = JSON.stringify(cmd)
    // Typed on after an answer was lost: had that first try been saved, this would be a second one.
    const first = (cmd.do === 'add' || cmd.do === 'update') && !unsure.has(what)
      ? [...unsure.values()].find(u => u.cmd.do === cmd.do && 'goal' in u.cmd && u.cmd.goal === cmd.goal) : undefined
    if (first) {
      await look(true)
      if (who !== owner) return 'refused'
      if (use.getState().offline) return 'offline'
      if (use.getState().world?.goals.some(g => g.doc.cmds.includes(first.id))) { unsure.clear(); return 'before' }
    }
    const id = unsure.get(what)?.id ?? newId()
    unsure.set(what, { id, cmd })
    const turn = ++asked
    try {
      const answer = await call('/api/goals', { method: 'POST', body: JSON.stringify({ ...cmd, id, today: todayISO() }) })
      unsure.clear()
      take(answer, who, turn)
      // A look that began later and was answered sooner may still show how it was before.
      if (who === owner && turn < shown) await look(true)
      return 'ok'
    } catch (e) {
      const { status, data } = e as { status?: number; data?: unknown }
      if (status !== 400 && status !== 403 && status !== 404 && status !== 409) return 'offline'
      unsure.delete(what)
      if (status === 409) { take(data, who, turn); return 'changed' }
      await look(true)
      return 'refused'
    }
  }

  return {
    use, follow, look, send,
    /** Whether it was asked for since this person signed in or the app started. */
    wasAsked: () => looked > -Infinity,
    opened() {
      if (!mayAsk() || use.getState().opened) return
      use.setState({ opened: true })
      save()
    }
  }
}

interface ProfileStore {
  getState(): { user: { id: string } | null; S: unknown }
  subscribe(fn: () => void): unknown
}
let session = (): { user: string | null; on: boolean } => ({ user: null, on: false })
export const goals = createGoals({ api, session: () => session(), storage: () => localStorage })
export const useGoals = goals.use

/** Joined to the profile it belongs to (store/useStore.js). */
export function connectGoals(profile: ProfileStore) {
  session = () => { const { user, S } = profile.getState(); return { user: user?.id ?? null, on: isOn(S, 'goals') } }
  goals.follow()
  profile.subscribe(goals.follow)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && goals.wasAsked()) void goals.look() })
  window.addEventListener('online', () => { if (goals.wasAsked()) void goals.look(true) })
}
