// The app's one food diary: the store joined to the profile it belongs to (store/useStore.js).
import { api } from '../api.js'
import { cleanDocs } from './doc.ts'
import { createFoodStore, GUEST } from './store.ts'
import type { Session } from './store.ts'

interface Profile { user: { id: string } | null; S: { resetAt?: number }; sync: { held?: boolean } }
interface ProfileStore {
  getState(): Profile
  subscribe(fn: (now: Profile, was: Profile) => void): unknown
}

let session = (): Session => ({ owner: GUEST, resetAt: 0, held: false })
export const food = createFoodStore({ api, session: () => session() })
export const useFood = food.use

/** While the app is open: what could not be sent is tried again this often, in ms. */
const RETRY_MS = 60000
/** Coming back to the app asks the server at most this often. */
const LOOK_MS = 15000

export function connectFood(profile: ProfileStore) {
  session = () => {
    const { user, S, sync } = profile.getState()
    return { owner: user?.id ?? GUEST, resetAt: Number(S.resetAt) || 0, held: !!sync.held }
  }
  profile.subscribe((now, was) => {
    if (!food.isOpen() || (now.user?.id === was.user?.id && now.S.resetAt === was.S.resetAt && !!now.sync.held === !!was.sync.held)) return
    void food.follow().then(() => food.flush())
  })
  let looked = 0
  const look = (always: boolean) => {
    if (!food.isOpen() || document.visibilityState !== 'visible' || (!always && Date.now() - looked < LOOK_MS)) return
    looked = Date.now()
    void food.flush()
  }
  document.addEventListener('visibilitychange', () => look(food.unsent() > 0))
  window.addEventListener('online', () => look(true))
  setInterval(() => { if (food.unsent()) look(true) }, RETRY_MS)
}

/** The profile as a backup holds it: with the food diary, when there is one. */
export async function withFood<T extends object>(S: T): Promise<T & { food?: unknown }> {
  const docs = await food.exported()
  const { food: _stray, ...rest } = S as T & { food?: unknown }
  return (docs ? { ...rest, food: docs } : rest) as T & { food?: unknown }
}

/** A backup read from a file, without its diary, which is stored apart; `food` is null when it has none. */
export function splitFood<T extends object>(state: T) {
  const { food: raw, ...rest } = state as T & { food?: unknown }
  const docs = cleanDocs(raw)
  return { state: rest as T, food: Object.keys(docs).length ? docs : null }
}
