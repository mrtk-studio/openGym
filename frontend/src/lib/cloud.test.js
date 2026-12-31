import { describe, it, expect } from 'vitest'
import { setDemoAside, DEMO_COPY } from './cloud.ts'

const store = o => { const m = new Map(Object.entries(o)); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k), all: () => Object.fromEntries(m) } }

describe('a browser that ran the demo at this address', () => {
  const demo = { gym_demo_seeded_v1: '1', gym_state_v1: '{"workouts":[1]}', gym_guest: '1', gym_dirty: '1', gym_display: 'x' }
  it('starts the hosted app empty, with the demo copy kept aside, once', () => {
    const s = store(demo)
    setDemoAside(s, true)
    expect(s.all()).toEqual({ [DEMO_COPY]: '{"workouts":[1]}', gym_display: 'x' })
    s.setItem('gym_state_v1', 'mine')
    setDemoAside(s, true)
    expect(s.getItem('gym_state_v1')).toBe('mine')
  })
  it('leaves other builds, a signed-in browser and one that never ran the demo alone', () => {
    for (const [o, on] of [[demo, false], [{ ...demo, gym_owner: 'u1' }, true], [{ gym_state_v1: 'x' }, true]]) {
      const s = store(o); setDemoAside(s, on); expect(s.all()).toEqual(o)
    }
  })
})
