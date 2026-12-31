import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from './app.js'
import { BackendError } from './backend.js'

const NOW = Date.parse('2027-04-25T12:00:00Z'), TODAY = '2027-04-25'
const jwt = sub => ['h', Buffer.from(JSON.stringify({ sub, exp: NOW / 1000 + 3600 })).toString('base64url'), 's'].join('.')
const cookie = who => `__Host-og_session=${jwt(who)}~r`
const id = n => '30000000-0000-4000-8000-00000000000' + n
let last = 0
const cmdId = () => '40000000-0000-4000-8000-' + String(++last).padStart(12, '0')

// The goals functions of schema.sql as far as this needs them; that file has its own checks.
function fakeBackend() {
  const goals = new Map(), reviews = new Map()
  const who = token => { const u = JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).sub; if (u === 'C') throw new BackendError(403, '42501'); return u }
  const sees = (row, u) => row.owner === u || row.owner === null
  return {
    goals_: goals, refusals: 0, race: null, down: false,
    async goals(token) {
      const u = who(token)
      if (this.down) throw new BackendError(503, 'unreachable')
      const out = all => [...all.values()].filter(r => sees(r, u)).map(r => ({ id: r.id, shared: r.owner === null, rev: r.rev, deleted: r.deleted, due: r.due, doc: JSON.parse(r.text) }))
      return { household: true, people: [{ id: 'A', name: 'Ann' }, { id: 'B', name: 'Bo' }], goals: out(goals), reviews: out(reviews) }
    },
    async goalsSave(token, docs) {
      const u = who(token)
      if (this.down) throw new BackendError(503, 'unreachable')
      const race = this.race; this.race = null
      if (race) await race()
      if (this.refusals > 0) { this.refusals--; return false }
      const table = d => (d.kind === 'goal' ? goals : reviews)
      for (const d of docs) { const row = table(d).get(d.id); if ((row && sees(row, u) ? row.rev : 0) !== d.over || (!d.over && row)) return false }
      for (const d of docs) table(d).set(d.id, { id: d.id, owner: d.shared ? null : u, rev: d.over + 1, deleted: d.deleted ? TODAY : null, due: d.due, text: JSON.stringify(d.doc) })
      return true
    }
  }
}

let be, app
const call = async (method, who, body, headers = {}) => {
  const r = await app(new Request('https://gym.test/api/goals', { method, headers: { ...(who ? { cookie: cookie(who) } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }))
  return { status: r.status, body: await r.json() }
}
const draft = more => ({ name: 'Car', side: 'ours', kind: 'down', unit: '$', why: '', start: 12000, target: 0, startDay: '2027-01-01', due: '2027-12-31', steps: [], milestones: [], ...more })
const send = (who, cmd) => call('POST', who, { id: cmdId(), today: TODAY, ...cmd })
const update = (goal, value) => ({ do: 'update', goal, value, day: TODAY, note: '' })
const values = goal => JSON.parse(be.goals_.get(goal).text).updates.map(u => u.value)

beforeEach(async () => {
  be = fakeBackend(); app = createApp({ backend: be, now: () => NOW })
  await send('A', { do: 'add', goal: id(1), draft: draft() })
  await send('A', { do: 'add', goal: id(2), draft: draft({ name: 'Secret', side: 'mine' }) })
})

describe('goals', () => {
  it('needs a member who is signed in, on the app’s own pages', async () => {
    expect((await call('GET', null)).status).toBe(401)
    expect((await call('GET', 'C')).status).toBe(401)
    expect((await call('POST', 'A', { id: cmdId(), today: TODAY, ...update(id(1), 5) }, { origin: 'https://evil.test' })).status).toBe(403)
    expect(values(id(1))).toEqual([])
  })
  it('says who is asking, with everything they may see', async () => {
    const r = await call('GET', 'A')
    expect(r.body).toMatchObject({ me: 'A', household: true, reviews: [] })
    expect(r.body.goals.map(g => g.doc.name)).toEqual(['Car', 'Secret'])
  })
  it('answers for the other person’s private goal as for one that does not exist', async () => {
    const seen = await call('GET', 'B')
    expect(JSON.stringify(seen.body)).not.toContain('Secret')
    for (const cmd of [update(id(2), 5), { do: 'edit', goal: id(2), over: 1, draft: draft() }, { do: 'share', goal: id(2) }, { do: 'delete', goal: id(2) }]) {
      expect(await send('B', cmd)).toEqual(await send('B', { ...cmd, goal: id(9) }))
    }
    expect((await send('B', update(id(2), 5))).status).toBe(404)
  })
  it('keeps two updates that arrive at once', async () => {
    be.race = () => send('B', update(id(1), 8000))
    const r = await send('A', update(id(1), 7900))
    expect(r.status).toBe(200)
    expect(values(id(1))).toEqual([8000, 7900])
    expect(r.body.goals[0].doc.updates).toHaveLength(2)
  })
  it('tries again three times, then says it is busy', async () => {
    be.refusals = 3
    expect((await send('A', update(id(1), 8000))).status).toBe(200)
    expect(values(id(1))).toEqual([8000])
    be.refusals = 4
    expect((await send('A', update(id(1), 7000))).status).toBe(503)
    expect(values(id(1))).toEqual([8000])
  })
  it('counts a command that is sent again once', async () => {
    const cmd = { id: cmdId(), today: TODAY, ...update(id(1), 8000) }
    await call('POST', 'A', cmd)
    const again = await call('POST', 'A', cmd)
    expect([again.status, values(id(1))]).toEqual([200, [8000]])
  })
  it('hands back the current goal when an edit was made from an older one', async () => {
    await send('B', update(id(1), 8000))
    const r = await send('A', { do: 'edit', goal: id(1), over: 1, draft: draft({ name: 'Van' }) })
    expect(r).toMatchObject({ status: 409, body: { code: 'changed', me: 'A' } })
    expect(r.body.goals[0].doc.updates).toHaveLength(1)
  })
  it('refuses what is invalid or not allowed', async () => {
    expect((await send('A', update(id(1), -5))).status).toBe(400)
    expect((await send('A', { do: 'add', goal: 'not-a-uuid', draft: draft() })).status).toBe(400)
    expect((await send('A', { ...update(id(1), 5), id: 'short' })).status).toBe(400)
    expect((await send('A', { do: 'share', goal: id(1) })).status).toBe(403)
  })
  it('stores text the database can hold', async () => {
    await send('A', { ...update(id(1), 8000), note: 'half \ud83d and \0' })
    expect(JSON.parse(be.goals_.get(id(1)).text).updates[0].note).toBe('half \ufffd and')
  })
  it('logs nothing that was typed', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    be.down = true
    expect((await send('A', { ...update(id(1), 81234), note: 'Private words' })).status).toBe(503)
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/81234|Private|3000/)
    log.mockRestore()
  })
})
