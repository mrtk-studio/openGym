// @vitest-environment happy-dom
// The food diary follows the profile it belongs to: sign-in, sign-out, reset, account deletion and
// backups (lib/food/live.ts). The api is a small server with both kinds of document.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const srv = vi.hoisted(() => ({ down: false, state: null, rev: 0, food: {}, clock: 100 }))
vi.mock('../lib/api.js', async importOriginal => ({
  ...(await importOriginal()),
  api: async (path, opts = {}) => {
    if (srv.down) throw new Error('offline')
    const body = opts.body ? JSON.parse(opts.body) : null
    const url = new URL(path, 'http://x')
    if (url.pathname === '/api/data/rev') return { rev: srv.rev }
    if (url.pathname === '/api/data' && opts.method === 'PUT') { srv.state = body.state; return { ok: true, rev: ++srv.rev } }
    if (url.pathname === '/api/data') return { state: srv.state, rev: srv.rev }
    if (url.pathname === '/api/food' && opts.method === 'PUT') {
      if ((srv.food[body.id]?.rev || 0) !== body.over) throw Object.assign(new Error('conflict'), { status: 409, data: srv.food[body.id] || { rev: 0, doc: { items: {} } } })
      srv.food[body.id] = { rev: ++srv.clock, doc: body.doc }
      return { rev: srv.clock }
    }
    if (url.pathname === '/api/food') {
      const ids = url.searchParams.get('ids')
      return { docs: ids === null ? Object.fromEntries(Object.entries(srv.food).map(([k, v]) => [k, v.rev])) : Object.fromEntries(ids.split(',').map(i => [i, srv.food[i]])) }
    }
    return {}
  }
}))
const asked = vi.hoisted(() => [])
vi.mock('../sheets.jsx', () => ({ confirmSheet: o => asked.push(o), menuSheet: o => asked.push(o), askAddDeviceData: async () => false }))
import { useStore } from './useStore.js'
import { food, useFood, withFood } from '../lib/food/live.ts'
import { put } from '../lib/food/doc.ts'
import { confirmBackupImport } from '../components/backup-restore.js'
import { setHostedBuild } from '../lib/modules.js'

const MONTH = '2026-12'
const eat = (id, t = Date.now()) => food.edit(MONTH, d => put(d, id, { name: id }, t))
const shown = () => Object.entries(useFood.getState().docs[MONTH]?.items || {}).filter(([, x]) => !x.gone).map(([k]) => k).sort()
const sent = () => Object.entries(srv.food[MONTH]?.doc.items || {}).filter(([, x]) => !x.gone).map(([k]) => k).sort()
const st = () => useStore.getState()

beforeEach(async () => {
  srv.down = false
  if (st().user) await st().signOut({ force: true })
  await food.forget('A'); await food.forget('B'); await food.forget('guest')
  Object.assign(srv, { state: null, rev: 0, food: {} })
  st().setUser({ id: 'A', name: 'Ann' })
  await food.open()
})

describe('food and the profile', () => {
  it('leaves with a sign-out and comes back with the account', async () => {
    eat('egg'); expect(await st().signOut()).toEqual({ owed: false })
    await food.follow()
    expect(sent()).toEqual(['egg']); expect(shown()).toEqual([])
    st().setUser({ id: 'A', name: 'Ann' }); await food.flush()
    expect(shown()).toEqual(['egg'])
  })
  it('stops a sign-out that would lose food, and keeps it when forced', async () => {
    srv.down = true; eat('egg')
    const r = await st().signOut()
    expect(r).toMatchObject({ owed: true }); expect(st().user.id).toBe('A')
    await st().signOut({ force: true }); await food.follow(); expect(shown()).toEqual([])
    srv.down = false
    st().setUser({ id: 'B', name: 'Bo' }); await food.flush(); expect(shown()).toEqual([]); expect(sent()).toEqual([])
    await st().signOut(); st().setUser({ id: 'A', name: 'Ann' }); await food.flush()
    expect(shown()).toEqual(['egg']); expect(sent()).toEqual(['egg'])
  })
  it('is emptied by "Reset everything"', async () => {
    eat('egg'); await food.flush()
    await st().resetEverything(); await food.follow(); await food.flush()
    expect(shown()).toEqual([]); expect(sent()).toEqual([])
    eat('new', Date.now() + 5); await food.flush()
    expect(sent()).toEqual(['new'])
  })
  it('goes with a deleted account, sent or not', async () => {
    eat('egg'); await food.flush(); await st().deleteAccount('Ann')
    srv.food = {}
    st().setUser({ id: 'A', name: 'Ann' }); await food.flush()
    expect(shown()).toEqual([])
  })
  it('asks once about what a guest noted, and leaves it out after a no', async () => {
    await st().signOut(); await food.follow(); eat('guest'); await food.flush()
    expect(srv.food).toEqual({})
    const no = vi.fn(async () => false)
    st().setUser({ id: 'A', name: 'Ann' }, { adopt: true }); await st().adoptProfile(no); await food.flush()
    expect(no).toHaveBeenCalledTimes(1); expect(no).toHaveBeenCalledWith({ food: 1 }); expect(sent()).toEqual([])
    await st().signOut(); st().setUser({ id: 'A', name: 'Ann' }, { adopt: true }); await st().adoptProfile(async () => true); await food.flush()
    expect(sent()).toEqual(['guest'])
  })
  it('is in a backup, and comes back from one', async () => {
    eat('egg'); const backup = JSON.parse(JSON.stringify(await withFood(st().S)))
    expect(Object.keys(backup.food[MONTH].items)).toEqual(['egg'])
    food.edit(MONTH, d => ({ items: { ...d.items, egg: { t: Date.now() + 1, gone: true } } })); eat('later'); await food.flush()
    const imported = async file => {
      asked.length = 0
      await new Promise(done => confirmBackupImport({ state: file, files: [] }, { onDone: done }).then(() => asked[0].onConfirm()))
      await food.flush()
      return asked[0].message
    }
    await imported(backup)
    expect(shown()).toEqual(['egg']); expect(sent()).toEqual(['egg'])
    expect(st().S.food).toBeUndefined()
    const { food: _, ...without } = backup
    expect(await imported(without)).toContain('no food diary')
    setHostedBuild(true); expect(await imported(without)).toMatch(/Your goals stay\.$/); setHostedBuild(false)
    expect(shown()).toEqual(['egg'])
  })
})
