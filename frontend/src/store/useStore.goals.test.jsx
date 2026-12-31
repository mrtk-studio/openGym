// @vitest-environment happy-dom
// Goals follow the person who is signed in (lib/goals/live.ts), and nothing of them stays behind.
import { beforeEach, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => [])
vi.mock('../lib/api.js', async importOriginal => ({
  ...(await importOriginal()),
  api: async path => { calls.push(path); return path === '/api/goals' ? { me: 'A', household: true, people: [], reviews: [], goals: [{ id: 'g', shared: false, rev: 1, doc: { name: 'Secret' } }] } : {} }
}))
import { useStore } from './useStore.js'
import { goals, useGoals } from '../lib/goals/live.ts'
import { setHostedBuild } from '../lib/modules.js'

const st = () => useStore.getState()
const stored = () => JSON.stringify({ ...localStorage })
const asked = () => calls.filter(p => p === '/api/goals').length
beforeEach(async () => {
  if (st().user) await st().signOut({ force: true })
  setHostedBuild(true); calls.length = 0
  st().setUser({ id: 'A', name: 'Ann' })
})

it('leave with a sign-out', async () => {
  await goals.look(true)
  expect(useGoals.getState().world.goals).toHaveLength(1); expect(stored()).toContain('Secret')
  await st().signOut()
  expect(useGoals.getState().world).toBeNull(); expect(stored()).not.toContain('Secret')
})
it('are not shown to the next account', async () => {
  await goals.look(true)
  st().setUser({ id: 'B', name: 'Bo' })
  expect(useGoals.getState().world).toBeNull(); expect(stored()).not.toContain('Secret')
})
it('are never asked for where the app is not hosted, or while the module is off', async () => {
  setHostedBuild(false); await goals.look(true)
  setHostedBuild(true); st().update(s => { s.modules = { goals: false } }); await goals.look(true)
  expect(asked()).toBe(0)
})
it('are asked for again when the app comes back to the front, once they were shown', async () => {
  window.dispatchEvent(new Event('online')); expect(asked()).toBe(0)
  await goals.look(true); window.dispatchEvent(new Event('online'))
  expect(asked()).toBe(2)
})
