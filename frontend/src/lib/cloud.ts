import { DEMO_SEEDED } from './demo.js'

const BUILD = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_CLOUD === '1'

/**
 * The hosted web app (docs/CLOUD.md): sign-in is an e-mail and a password, made by the owner.
 * The build says so too (VITE_CLOUD=1), so a server that cannot answer does not bring back the
 * passkey and guest buttons.
 */
export const cloudOn = (config: { cloud?: boolean } | null | undefined): boolean => BUILD || config?.cloud === true

export const DEMO_COPY = 'gym_demo_copy'

/**
 * A browser that ran the demo at the address the hosted app now has still holds the example
 * history, and the first sign-in would add it to the account. It is moved aside before the store
 * reads it: kept under its own key, in case someone typed something of their own into the demo.
 */
export function setDemoAside(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, on = BUILD): void {
  try {
    if (!on || !storage.getItem(DEMO_SEEDED) || storage.getItem('gym_owner')) return
    const demo = storage.getItem('gym_state_v1')
    // Taken out first: a full storage must not keep the example history in place.
    for (const k of ['gym_state_v1', 'gym_state_wid', 'gym_state_owner', 'gym_dirty', 'gym_guest', DEMO_SEEDED]) storage.removeItem(k)
    if (demo) storage.setItem(DEMO_COPY, demo)
  } catch { /* storage is off or full */ }
}
