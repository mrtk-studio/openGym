// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { createGoals } from './live.ts'
import type { NewCommand } from './live.ts'

type Call = { path: string; body: Record<string, unknown> | null }
const world = (name: string) => ({ household: true, people: [], reviews: [], goals: [{ id: 'g', shared: true, rev: 1, deleted: null, doc: { name } }] })
let calls: Call[], who: { user: string | null; on: boolean }, answer: (c: Call) => unknown, now: number
const make = (storage: Storage = localStorage) => createGoals({
  api: async (path: string, opts?: { body?: string }) => { const c = { path, body: opts?.body ? JSON.parse(opts.body) : null }; calls.push(c); return answer(c) },
  session: () => who, storage: () => storage, now: () => now
})
const fail = (status?: number, data?: unknown) => { throw Object.assign(new Error('no'), { status, data }) }
const cmd: NewCommand = { do: 'keep-plan', goal: 'g' }
const name = (g: ReturnType<typeof make>) => g.use.getState().world?.goals[0]?.doc.name

beforeEach(() => {
  localStorage.clear(); calls = []; now = Date.parse('2027-04-25T12:00:00Z'); who = { user: 'A', on: true }
  answer = () => ({ me: 'A', ...world('Server') })
})

describe('the copy on the device', () => {
  it('shows at once, then becomes the server’s', async () => {
    const first = make(); first.follow(); await first.look()
    answer = () => ({ me: 'A', ...world('Newer') })
    const next = make(); next.follow()
    expect(name(next)).toBe('Server')
    expect(next.use.getState()).toMatchObject({ ready: true, me: 'A', asOf: now })
    await next.look(); expect(name(next)).toBe('Newer')
  })
  it('stays when there is no connection, with its time', async () => {
    const g = make(); g.follow(); await g.look()
    const then = now; now += 60000; answer = () => fail()
    await g.look()
    expect(g.use.getState()).toMatchObject({ offline: true, asOf: then, ready: true }); expect(name(g)).toBe('Server')
    answer = () => ({ me: 'A', ...world('Back') }); await g.look(true)
    expect(g.use.getState().offline).toBe(false)
  })
  it('asks at most every 15 seconds', async () => {
    const g = make(); g.follow(); await g.look(); await g.look(); now += 14000; await g.look(); expect(calls).toHaveLength(1)
    await g.look(true); now += 15000; await g.look(); expect(calls).toHaveLength(3)
  })
  it('remembers that Goals was opened', () => {
    const g = make(); g.follow(); expect(g.use.getState().opened).toBe(false); g.opened()
    const next = make(); next.follow(); expect(next.use.getState().opened).toBe(true)
  })
  it('asks nothing while signed out, or while Goals is off', async () => {
    who = { user: 'A', on: false }; const g = make(); g.follow(); await g.look(true); expect(await g.send(cmd)).toBe('refused')
    who = { user: null, on: true }; g.follow(); await g.look(true)
    expect(calls).toEqual([])
  })
  it('works when storage is full or blocked', async () => {
    const no = () => { throw new Error('blocked') }
    const g = make({ getItem: no, setItem: no, removeItem: no, key: no, get length(): number { return no() }, clear: no } as unknown as Storage)
    g.follow(); await g.look(); g.opened(); expect(name(g)).toBe('Server'); g.follow()
  })
  it('ignores a damaged copy', () => {
    localStorage.setItem('gym_goals:A', '{"world":{"goals":5}}')
    const g = make(); g.follow(); expect(g.use.getState()).toMatchObject({ world: null, ready: false })
  })
})

describe('another person', () => {
  it('finds nothing of the last one, on screen or in storage', async () => {
    const g = make(); g.follow(); await g.look()
    who = { user: null, on: true }; g.follow()
    expect(g.use.getState()).toMatchObject({ world: null, me: null, asOf: null }); expect(localStorage.length).toBe(0)
    who = { user: 'A', on: true }; g.follow(); await g.look()
    who = { user: 'B', on: true }; g.follow()
    expect(name(g)).toBeUndefined(); expect(JSON.stringify({ ...localStorage })).not.toContain('Server')
  })
  it('does not get an answer that was on its way', async () => {
    let give = (_: unknown) => {}
    answer = () => new Promise(r => { give = r })
    const g = make(); g.follow(); const looking = g.look()
    who = { user: 'B', on: true }; g.follow(); give({ me: 'A', ...world('Late') }); await looking
    expect(name(g)).toBeUndefined(); expect(localStorage.getItem('gym_goals:B')).toBeNull()
  })
})

describe('sending', () => {
  it('adds an id and the person’s day, and takes the answer', async () => {
    const g = make(); g.follow(); answer = () => ({ me: 'A', ...world('Saved') })
    expect(await g.send(cmd)).toBe('ok')
    expect(calls[0]?.body).toMatchObject({ do: 'keep-plan', goal: 'g', today: expect.stringMatching(/^\d{4}-\d\d-\d\d$/), id: expect.stringMatching(/^[0-9a-f-]{36}$/) })
    expect(name(g)).toBe('Saved')
  })
  it('uses the same id when the same thing is tried again, and a new one after it worked', async () => {
    const g = make(); g.follow(); answer = () => fail()
    expect([await g.send(cmd), await g.send(cmd)]).toEqual(['offline', 'offline'])
    answer = () => ({ me: 'A', ...world('x') }); await g.send(cmd); await g.send(cmd)
    const ids = calls.map(c => c.body?.id)
    expect(ids[0]).toBe(ids[2]); expect(ids[1]).toBe(ids[2]); expect(ids[3]).not.toBe(ids[2])
  })
  it('takes the current version when something changed meanwhile', async () => {
    const g = make(); g.follow(); answer = () => fail(409, { code: 'changed', me: 'A', ...world('Theirs') })
    expect(await g.send(cmd)).toBe('changed'); expect(name(g)).toBe('Theirs')
  })
  it('looks again when it was refused', async () => {
    const g = make(); g.follow(); answer = c => (c.body ? fail(404, { code: 'missing' }) : { me: 'A', ...world('Now') })
    expect(await g.send(cmd)).toBe('refused'); expect(name(g)).toBe('Now')
  })
  it('is not undone by an older answer that arrives later', async () => {
    let give = (_: unknown) => {}
    const g = make(); g.follow()
    answer = c => (c.body ? { me: 'A', ...world('Saved') } : new Promise(r => { give = r }))
    const looking = g.look(); await g.send(cmd); give({ me: 'A', ...world('Before') }); await looking
    expect(name(g)).toBe('Saved')
  })
})

describe('after a lost answer', () => {
  it('a later save of the same kind is a new one', async () => {
    const g = make(); g.follow(); answer = () => fail(); await g.send(cmd)
    answer = () => ({ me: 'A', ...world('Server') }); await g.send({ do: 'state', goal: 'g', state: 'active' }); await g.send(cmd)
    expect(calls[2]!.body!.id).not.toBe(calls[0]!.body!.id)
  })
  it('a saved change is shown even when a look overtook it', async () => {
    const g = make(); g.follow(); let let_go = () => {}
    answer = c => (c.body ? new Promise(done => { let_go = () => done({ me: 'A', ...world('Saved') }) }) : { me: 'A', ...world('Old') })
    const sent = g.send(cmd); await g.look(true); expect(name(g)).toBe('Old')
    answer = () => ({ me: 'A', ...world('Saved') }); let_go(); expect(await sent).toBe('ok'); expect(name(g)).toBe('Saved')
  })
})
