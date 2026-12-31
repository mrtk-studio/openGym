import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFoodStore, GUEST } from './store.ts'
import { memoryBackend } from './idb.ts'
import type { Backend } from './idb.ts'
import type { FoodDoc, Item } from './types.ts'
import { mergeDoc } from './doc.ts'
import { put, remove } from './doc.ts'

/** A server as api/server.js is: one revision per document, compare and swap. */
function fakeServer() {
  const people: Record<string, Record<string, { rev: number; doc: FoodDoc }>> = {}
  const srv = {
    people, down: false, supported: true, calls: [] as string[], clock: 1000,
    beforePut: null as null | (() => void),
    api: (who: () => string) => async (path: string, opts?: { method?: string; body?: string }) => {
      srv.calls.push((opts?.method ?? 'GET') + ' ' + path)
      if (srv.down) throw new Error('offline')
      if (!srv.supported) throw Object.assign(new Error('not found'), { status: 404 })
      const mine = people[who()] ??= {}
      if (opts?.method === 'PUT') {
        srv.beforePut?.(); srv.beforePut = null
        const { id, over, doc } = JSON.parse(opts.body!)
        if ((mine[id]?.rev ?? 0) !== over) throw Object.assign(new Error('conflict'), { status: 409, data: { rev: mine[id]?.rev ?? 0, doc: mine[id]?.doc ?? { items: {} } } })
        mine[id] = { rev: ++srv.clock, doc }
        return { rev: srv.clock }
      }
      const ids = new URL(path, 'http://x').searchParams.get('ids')
      return structuredClone({ docs: ids === null ? Object.fromEntries(Object.entries(mine).map(([k, v]) => [k, v.rev])) : Object.fromEntries(ids.split(',').filter(i => mine[i]).map(i => [i, mine[i]])) })
    },
  }
  return srv
}
const names = (doc?: FoodDoc) => Object.entries(doc?.items ?? {}).filter(([, x]) => !('gone' in x)).map(([k]) => k).sort()
const add = (id: string, t = 10) => (d: FoodDoc) => put(d, id, { name: id } as unknown as Item, t)

let srv: ReturnType<typeof fakeServer>, session: { owner: string; resetAt: number; held: boolean }
const device = (backend: Backend = memoryBackend(), s = session) => createFoodStore({ backend, api: srv.api(() => s.owner), session: () => s, delay: 0 })
beforeEach(() => { srv = fakeServer(); session = { owner: 'A', resetAt: 0, held: false } })

describe('food store', () => {
  it('shows an entry at once, keeps it on the device and sends it', async () => {
    const disk = memoryBackend(), a = device(disk)
    await a.open()
    a.edit('2026-12', add('egg'))
    expect(names(a.use.getState().docs['2026-12'])).toEqual(['egg'])
    await a.flush()
    expect(names(srv.people.A!['2026-12']!.doc)).toEqual(['egg'])
    expect(a.unsent()).toBe(0)
    const again = device(disk); srv.down = true
    await again.open()
    expect(names(again.use.getState().docs['2026-12'])).toEqual(['egg'])
  })
  it('keeps what was added offline and sends it later', async () => {
    const disk = memoryBackend(), a = device(disk)
    await a.open(); srv.down = true
    a.edit('2026-12', add('egg')); await a.flush()
    expect(a.unsent()).toBe(1)
    srv.down = false
    const later = device(disk); await later.open(); await later.flush()
    expect(names(srv.people.A!['2026-12']!.doc)).toEqual(['egg'])
  })
  it('joins what two devices added at the same time', async () => {
    const a = device(), b = device()
    await a.open(); await b.open()
    a.edit('2026-12', add('a')); b.edit('2026-12', add('b'))
    await a.flush(); await b.flush(); await a.flush()
    for (const d of [a, b]) expect(names(d.use.getState().docs['2026-12'])).toEqual(['a', 'b'])
    a.edit('2026-12', d => remove(d, 'b', 20)); await a.flush(); await b.flush()
    expect(names(b.use.getState().docs['2026-12'])).toEqual(['a'])
  })
  it('does not lose an edit made while a save is on its way, nor another device writing first', async () => {
    const a = device(); await a.open()
    srv.beforePut = () => { srv.people.A!['2026-12'] = { rev: 5, doc: { items: { b: { t: 3, name: 'b' } } } }; a.edit('2026-12', add('c')) }
    a.edit('2026-12', add('a')); await a.flush(); await a.flush()
    expect(names(srv.people.A!['2026-12']!.doc)).toEqual(['a', 'b', 'c'])
    expect(a.unsent()).toBe(0)
  })
  it('asks only for what changed', async () => {
    const a = device(); await a.open()
    a.edit('2026-12', add('a')); await a.flush(); srv.calls = []
    await a.flush()
    expect(srv.calls).toEqual(['GET /api/food'])
  })
  it('never shows one account the food of another', async () => {
    const disk = memoryBackend(), a = device(disk)
    await a.open(); a.edit('2026-12', add('a')); await a.flush()
    session.owner = 'B'; await a.follow()
    expect(a.use.getState().docs).toEqual({})
    a.edit('2026-12', add('b')); await a.flush()
    expect(names(srv.people.B!['2026-12']!.doc)).toEqual(['b'])
    session.owner = 'A'; await a.follow()
    expect(names(a.use.getState().docs['2026-12'])).toEqual(['a'])
  })
  it('leaves nothing behind after a sign-out, except what was never sent', async () => {
    const disk = memoryBackend(), a = device(disk)
    await a.open(); a.edit('2026-11', add('sent')); await a.flush()
    srv.down = true; a.edit('2026-12', add('unsent')); await a.flush()
    await a.signedOut('A')
    expect((await disk.all('A')).map(r => r.id)).toEqual(['2026-12'])
    await a.forget('A')
    expect(await disk.all('A')).toEqual([])
  })
  it('drops what a reset wiped, here and on the server, and keeps what came after', async () => {
    const a = device(); await a.open()
    a.edit('2026-12', add('old', 10)); a.edit('2026-12', add('new', 60)); await a.flush()
    session.resetAt = 50; await a.follow(); await a.flush()
    expect(names(a.use.getState().docs['2026-12'])).toEqual(['new'])
    expect(names(srv.people.A!['2026-12']!.doc)).toEqual(['new'])
  })
  it('does not take a stamp for this account\'s while the copy is still being decided on', async () => {
    const a = device(); await a.open(); a.edit('2026-12', add('x', 10)); await a.flush()
    session = Object.assign(session, { held: true, resetAt: 50 }); await a.follow()
    expect(names(a.use.getState().docs['2026-12'])).toEqual(['x'])
  })
  it('works without a server that knows food, and asks it once', async () => {
    const a = device(); srv.supported = false; await a.open()
    a.edit('2026-12', add('a')); await a.flush(); await a.flush()
    expect(srv.calls).toEqual(['GET /api/food'])
    expect(a.unsent()).toBe(0)
    expect(names(a.use.getState().docs['2026-12'])).toEqual(['a'])
  })
  it('sends a guest\'s food nowhere until they sign in and say yes', async () => {
    const g = device(memoryBackend(), session = { owner: GUEST, resetAt: 0, held: false }); await g.open()
    g.edit('2026-12', add('g')); await g.flush()
    expect(srv.calls).toEqual([])
    expect(await g.guestCount()).toBe(1)
    session.owner = 'A'; await g.follow(); await g.adoptGuest(); await g.flush()
    expect(names(srv.people.A!['2026-12']!.doc)).toEqual(['g'])
    expect(await g.guestCount()).toBe(0)
  })
  it('goes on in memory when the device cannot store, and says so', async () => {
    const disk = memoryBackend(); disk.update = async () => { throw new Error('quota') }
    const a = device(disk); await a.open()
    a.edit('2026-12', add('a')); await a.flush()
    expect(a.use.getState().unsaved).toBe(true)
    expect(names(srv.people.A!['2026-12']!.doc)).toEqual(['a'])
  })
  it('sends again what the server lost', async () => {
    const a = device(); await a.open(); a.edit('2026-12', add('a')); await a.flush()
    srv.people.A = {}; await a.flush()
    expect(names(srv.people.A['2026-12']?.doc)).toEqual(['a'])
  })
  it('sees what another tab saved', async () => {
    const disk = memoryBackend(), a = device(disk), b = device(disk)
    await a.open(); await b.open(); srv.down = true
    a.edit('2026-12', add('a')); await a.flush()
    b.edit('2026-12', add('b')); await b.flush()
    expect(names(b.use.getState().docs['2026-12'])).toEqual(['a', 'b'])
    expect(names((await disk.all('A'))[0]!.doc)).toEqual(['a', 'b'])
  })
  it('replaces the diary with a backup\'s, on every device, or joins the two', async () => {
    const a = device(), b = device()
    await a.open(); a.edit('2026-12', add('mine', 100)); a.edit('2026-11', add('older', 100)); await a.flush(); await b.open(); await b.flush()
    await a.restore({ '2026-12': { items: { backup: { t: 5, name: 'b' } } } }, { replace: true }); await a.flush(); await b.flush()
    for (const d of [a, b]) expect([names(d.use.getState().docs['2026-12']), names(d.use.getState().docs['2026-11'])]).toEqual([['backup'], []])
    await a.restore({ '2026-12': { items: { more: { t: 5, name: 'm' } } } }, { replace: false })
    expect(names(a.use.getState().docs['2026-12'])).toEqual(['backup', 'more'])
  })
  it('hands a backup every document, also when nothing opened the diary yet', async () => {
    const disk = memoryBackend(), a = device(disk); await a.open(); a.edit('main', add('m')); await a.flush()
    const fresh = device(disk)
    expect(names((await fresh.exported())!.main)).toEqual(['m'])
    expect(await device().exported()).toBeNull()
  })
})
