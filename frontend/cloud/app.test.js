import { describe, it, expect, vi, beforeEach } from 'vitest'
import { gzipSync } from 'node:zlib'
import { createApp } from './app.js'
import { BackendError } from './backend.js'

const HOUR = 3600000
const jwt = (sub, exp) => ['h', Buffer.from(JSON.stringify({ sub, exp: Math.floor(exp / 1000) })).toString('base64url'), 's'].join('.')

// The backend with its rules (schema.sql has its own checks): one document each, compare and swap.
function fakeBackend() {
  const people = { 'a@x.test': { id: 'A', name: 'Ann', pw: 'correct horse' }, 'b@x.test': { id: 'B', name: 'Bo', pw: 'battery staple' }, 'c@x.test': { id: 'C', pw: 'no member here' } }
  const docs = {}, foods = {}, sessions = new Map()
  let n = 0
  const mint = (id, ttl = HOUR) => { const s = { access: jwt(id, Date.now() + ttl) + ++n, refresh: 'r' + n }; sessions.set(s.access, id); sessions.set(s.refresh, id); return s }
  const who = t => { const id = sessions.get(t); if (!id || id === 'C') throw new BackendError(403, '42501'); return id }
  return {
    people, docs, sessions, mint, down: false,
    async signIn(email, pw) { const p = people[email]; if (!p || p.pw !== pw) throw new BackendError(400, 'invalid_credentials'); return mint(p.id) },
    async refresh(r) { if (this.down) throw new BackendError(503); const id = sessions.get(r); if (!id) throw new BackendError(400, 'refresh_token_not_found'); return mint(id) },
    async signOut(t, scope) {
      const id = sessions.get(t)
      for (const [k, v] of sessions) if (v === id && (scope === 'global' || (scope === 'others') !== (k === t))) sessions.delete(k)
    },
    async setPassword(t, current, pw) { if (Object.values(people).find(p => p.id === who(t)).pw !== current) throw new BackendError(400, 'current_password_required'); Object.values(people).find(p => p.id === who(t)).pw = pw },
    async me(t) { const id = sessions.get(t), e = Object.keys(people).find(k => people[k].id === id); return id && id !== 'C' ? { id, name: people[e].name, email: e } : null },
    async load(t) { if (this.down) throw new BackendError(503); const d = docs[who(t)]; return { rev: d ? JSON.parse(d)._rev : 0, wid: d ? JSON.parse(d)._wid : null, doc: d ? JSON.parse(d) : null } },
    async rev(t) { const d = docs[who(t)]; const x = d && JSON.parse(d); return { rev: x?._rev || 0, wid: x?._wid || null } },
    async save(t, cur, doc) {
      const id = who(t), have = docs[id] ? JSON.parse(docs[id]) : null
      if ((have?._rev || 0) !== (cur?._rev || 0) || (have?._wid ?? null) !== (cur?._wid ?? null)) return false
      docs[id] = JSON.stringify(doc); return true
    },
    async food(t) { return Object.fromEntries(Object.entries(foods[who(t)] || {}).map(([k, v]) => [k, v.rev])) },
    async foodLoad(t, ids) { const mine = foods[who(t)] || {}; return Object.fromEntries(ids.filter(i => mine[i]).map(i => [i, { rev: mine[i].rev, doc: JSON.parse(mine[i].text) }])) },
    async foodSave(t, id, over, rev, doc) {
      const mine = foods[who(t)] ||= {}
      if ((mine[id]?.rev || 0) !== over) return false
      mine[id] = { rev, text: JSON.stringify(doc) }; return true
    }
  }
}

let be, app
const call = async (method, path, { cookie, body, headers = {} } = {}) => {
  const r = await app(new Request('https://gym.test' + path, { method, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, ...(body !== undefined ? { body: body instanceof Uint8Array ? body : JSON.stringify(body) } : {}) }))
  const set = r.headers.getSetCookie()
  return { status: r.status, body: await r.json(), set, cookie: set[0]?.split(';')[0], headers: r.headers }
}
const login = async (name, password) => (await call('POST', '/api/login/password', { body: { name, password } })).cookie
const cookieOf = s => `__Host-og_session=${s.access}~${s.refresh}`
beforeEach(() => { be = fakeBackend(); app = createApp({ backend: be }) })

describe('sign-in', () => {
  it('signs a member in with a cookie page code cannot read', async () => {
    const r = await call('POST', '/api/login/password', { body: { name: ' A@x.test ', password: 'correct horse' } })
    expect(r.body).toEqual({ user: { id: 'A', name: 'Ann', admin: false } })
    expect(r.set[0]).toMatch(/HttpOnly; Secure; SameSite=Lax/)
    expect((await call('GET', '/api/me', { cookie: r.cookie })).body.user.id).toBe('A')
  })
  it('gives the same answer for a wrong password, an unknown address and no address', async () => {
    for (const [name, password] of [['a@x.test', 'nope'], ['z@x.test', 'nope'], ['Ann', 'correct horse'], [null, null]]) {
      const r = await call('POST', '/api/login/password', { body: { name, password } })
      expect([r.status, r.body.code, r.set.length]).toEqual([401, 'bad-credentials', 0])
    }
  })
  it('does not call the password wrong when the backend refuses for another reason', async () => {
    be.signIn = async () => { throw new BackendError(422, 'email_provider_disabled') }
    expect((await call('POST', '/api/login/password', { body: { name: 'a@x.test', password: 'correct horse' } })).status).toBe(503)
  })
  it('turns away an account that is not a member, and ends its session', async () => {
    const r = await call('POST', '/api/login/password', { body: { name: 'c@x.test', password: 'no member here' } })
    expect([r.status, r.body.code, r.set.length]).toEqual([403, 'disabled', 0])
  })
  it('refuses a request another site started', async () => {
    const cookie = await login('a@x.test', 'correct horse')
    for (const headers of [{ 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { origin: 'https://evil.test' }]) {
      expect((await call('PUT', '/api/data', { cookie, headers, body: { state: { workouts: [] } } })).status).toBe(403)
    }
    expect(be.docs.A).toBeUndefined()
  })
  it('signs out here, and everywhere', async () => {
    const one = await login('a@x.test', 'correct horse'), two = await login('a@x.test', 'correct horse')
    const out = await call('POST', '/api/logout', { cookie: one, body: {} })
    expect(out.set[0]).toMatch(/Max-Age=0/)
    expect((await call('GET', '/api/data', { cookie: two })).status).toBe(200)
    await call('POST', '/api/logout/all', { cookie: two, body: {} })
    expect((await call('GET', '/api/data', { cookie: two })).status).toBe(401)
  })
})

describe('sessions', () => {
  it('renews one about to run out and hands back the new cookie', async () => {
    const old = cookieOf(be.mint('A', 10000))
    const r = await call('GET', '/api/me', { cookie: old })
    expect(r.status).toBe(200)
    expect(r.cookie).not.toBe(old)
  })
  it('keeps the cookie on a refused save too, once renewed', async () => {
    const r = await call('PUT', '/api/data', { cookie: cookieOf(be.mint('A', 10000)), body: { state: null } })
    expect([r.status, r.set.length]).toEqual([400, 1])
  })
  it('never signs anyone out because the backend is down', async () => {
    const cookie = cookieOf(be.mint('A', 10000))
    be.down = true
    const r = await call('GET', '/api/me', { cookie })
    expect([r.status, r.set.length]).toEqual([503, 0])
  })
  it('keeps the session when a renewal is refused for a passing reason', async () => {
    for (const [status, code] of [[409, 'conflict'], [401, 'no_authorization']]) {
      be.refresh = async () => { throw new BackendError(status, code) }
      const r = await call('GET', '/api/me', { cookie: cookieOf(be.mint('A', 10000)) })
      expect([r.status, r.set.length]).toEqual([503, 0])
    }
  })
  it('never says "signed out everywhere" when it could not', async () => {
    expect((await call('POST', '/api/logout/all', { body: {} })).status).toBe(401)
    const cookie = await login('a@x.test', 'correct horse')
    be.signOut = async () => { throw new BackendError(403, 'session_not_found') }
    expect((await call('POST', '/api/logout/all', { cookie, body: {} })).status).toBe(401)
    expect((await call('POST', '/api/logout', { cookie, body: {} })).status).toBe(200)
  })
  it('ends one that was revoked', async () => {
    const s = be.mint('A', 10000); be.sessions.clear()
    const r = await call('GET', '/api/config', { cookie: cookieOf(s) })
    expect(r.body.signed_in).toBe(false)
    expect(r.set[0]).toMatch(/Max-Age=0/)
  })
})

describe('the profile', () => {
  let a, b
  beforeEach(async () => { a = await login('a@x.test', 'correct horse'); b = await login('b@x.test', 'battery staple') })
  const w = (id, d = '2026-01-01') => ({ id, d, entries: [] })
  const put = (cookie, state, extra) => call('PUT', '/api/data', { cookie, body: { state, stamped: true, ...extra } })

  it('is empty at first, then gives back what was saved', async () => {
    expect((await call('GET', '/api/data', { cookie: a })).body).toEqual({ state: null, rev: 0 })
    const r = await put(a, { workouts: [w('1')], routines: [], active: { x: 1 } })
    expect(r.body).toMatchObject({ ok: true, rev: 1 })
    const got = (await call('GET', '/api/data', { cookie: a })).body
    expect(got.rev).toBe(1)
    expect(got.state.workouts).toEqual([w('1')])
    expect(got.state).not.toHaveProperty('active')
    expect((await call('GET', '/api/data/rev', { cookie: a })).body).toEqual({ rev: 1, wid: r.body.wid })
  })
  it('keeps two people apart', async () => {
    await put(a, { workouts: [w('a')], routines: [] })
    expect((await call('GET', '/api/data', { cookie: b })).body.state).toBe(null)
    await put(b, { workouts: [w('b')], routines: [] })
    expect((await call('GET', '/api/data', { cookie: a })).body.state.workouts[0].id).toBe('a')
  })
  it('refuses a push over an older copy and sends the current one along', async () => {
    const first = (await put(a, { workouts: [w('1')], routines: [] })).body
    await put(a, { workouts: [w('1'), w('2')], routines: [] }, { baseRev: 1, baseWid: first.wid })
    const r = await put(a, { workouts: [w('1'), w('3')], routines: [] }, { baseRev: 1, baseWid: first.wid })
    expect(r.status).toBe(409)
    expect([r.body.rev, r.body.state.workouts.length]).toEqual([2, 2])
  })
  it('answers 409 when another device saves between the read and the write', async () => {
    const first = (await put(a, { workouts: [w('1')], routines: [] })).body
    const save = be.save
    be.save = vi.fn(async (...args) => { be.save = save; be.docs.A = JSON.stringify({ workouts: [w('other')], _rev: 2, _wid: 'zz' }); return save.apply(be, args) })
    const r = await put(a, { workouts: [w('1'), w('mine')], routines: [] }, { baseRev: 1, baseWid: first.wid })
    expect(r.status).toBe(409)
    expect(r.body.state.workouts[0].id).toBe('other')
  })
  it('refuses what would empty a profile', async () => {
    await put(a, { workouts: [w('1')], routines: [] })
    for (const state of [null, {}, { _rev: 5 }, [], { workouts: 'x' }]) expect((await put(a, state)).status).toBe(400)
    expect((await call('GET', '/api/data', { cookie: a })).body.state.workouts).toHaveLength(1)
  })
  it('takes gzip, refuses broken gzip, a bomb and a form', async () => {
    const gz = (raw, headers = {}) => call('PUT', '/api/data', { cookie: a, body: raw, headers: { 'Content-Encoding': 'gzip', ...headers } })
    expect((await gz(gzipSync(JSON.stringify({ state: { workouts: [], routines: [] } })))).status).toBe(200)
    expect((await gz(new Uint8Array([1, 2, 3]))).body.error).toBe('invalid gzip')
    expect((await gz(gzipSync(Buffer.alloc(9e6, 32)))).status).toBe(413)
    expect((await call('PUT', '/api/data', { cookie: a, body: {}, headers: { 'Content-Type': 'text/plain' } })).status).toBe(415)
  })
  it('goes by the row for the revision, so a day put back can be saved over', async () => {
    be.load = async () => ({ rev: 9, wid: 'row', doc: { workouts: [w('1')], routines: [], _rev: 3, _wid: 'old' } })
    be.save = vi.fn(async () => true)
    expect((await call('GET', '/api/data', { cookie: a })).body).toMatchObject({ rev: 9, state: { _rev: 9, _wid: 'row' } })
    expect((await put(a, { workouts: [w('1')], routines: [] }, { baseRev: 9, baseWid: 'row' })).body.rev).toBe(10)
    expect(be.save.mock.calls[0][1]).toMatchObject({ _rev: 9, _wid: 'row' })
  })
  it('cleans what the database cannot store, and leaves every other character', async () => {
    const note = 'a\u0000b \ud83d \u{1F4AA} é \\u0000'
    expect((await put(a, { workouts: [{ ...w('1'), note }], routines: [] })).status).toBe(200)
    expect((await call('GET', '/api/data', { cookie: a })).body.state.workouts[0].note).toBe('ab \ufffd \u{1F4AA} é \\u0000')
  })
  it('needs a session, and is never cached', async () => {
    for (const [m, p] of [['GET', '/api/data'], ['GET', '/api/data/rev'], ['GET', '/api/me'], ['GET', '/api/account/password']]) {
      const r = await call(m, p)
      expect(r.status).toBe(401)
      expect(r.headers.get('cache-control')).toMatch(/no-store/)
    }
    expect((await call('GET', '/api/data', { cookie: a })).headers.get('cache-control')).toMatch(/no-store/)
  })
})

describe('changing the password', () => {
  const change = (cookie, body) => call('POST', '/api/account/password', { cookie, body })
  it('asks for the current one, ends other sessions and keeps this one', async () => {
    const here = await login('a@x.test', 'correct horse'), there = await login('a@x.test', 'correct horse')
    expect((await change(here, { current: 'nope', next: 'a much better one' })).body.code).toBe('current-wrong')
    expect((await change(here, { current: 'correct horse', next: 'short' })).body.code).toBe('too-short')
    const r = await change(here, { current: 'correct horse', next: 'a much better one' })
    expect(r.status).toBe(200)
    expect((await call('GET', '/api/me', { cookie: r.cookie })).status).toBe(200)
    expect((await call('GET', '/api/me', { cookie: there })).status).toBe(401)
    expect(await login('a@x.test', 'correct horse')).toBeUndefined()
  })
})

it('says it is not there for a feature it does not have', async () => {
  expect((await call('GET', '/api/coach/status')).status).toBe(404)
})

describe('food', () => {
  const doc = (id, t = 1) => ({ items: { [id]: { t, name: id } } })
  let ann, bo
  beforeEach(async () => { ann = await login('a@x.test', 'correct horse'); bo = await login('b@x.test', 'battery staple') })
  const put = (cookie, body) => call('PUT', '/api/food', { cookie, body })

  it('stores a month and hands it back, to its owner only', async () => {
    const first = await put(ann, { id: '2026-12', over: 0, doc: doc('egg') })
    expect(first.status).toBe(200)
    expect((await call('GET', '/api/food', { cookie: ann })).body).toEqual({ docs: { '2026-12': first.body.rev } })
    expect((await call('GET', '/api/food?ids=2026-12,main', { cookie: ann })).body).toEqual({ docs: { '2026-12': { rev: first.body.rev, doc: doc('egg') } } })
    expect((await call('GET', '/api/food', { cookie: bo })).body).toEqual({ docs: {} })
    expect((await call('GET', '/api/food?ids=2026-12', { cookie: bo })).body).toEqual({ docs: {} })
  })
  it('refuses to write over what the device has not read, and answers with it', async () => {
    const { rev } = (await put(ann, { id: 'main', over: 0, doc: doc('a') })).body
    for (const over of [0, rev - 1]) {
      const r = await put(ann, { id: 'main', over, doc: doc('b') })
      expect([r.status, r.body.rev, r.body.doc]).toEqual([409, rev, doc('a')])
    }
    expect((await put(ann, { id: 'main', over: rev, doc: doc('b') })).body.rev).toBeGreaterThan(rev)
  })
  it('refuses what is no food document', async () => {
    for (const body of [{ id: '../x', over: 0, doc: doc('a') }, { id: 'main', over: 0, doc: { items: [] } }, { id: 'main', over: -1, doc: doc('a') }, { id: 'main', doc: doc('a') }]) expect((await put(ann, body)).status).toBe(400)
    expect((await put(ann, { id: 'main', over: 0, doc: { items: { a: { t: 1, x: 'y'.repeat(2.2e6) } } } })).status).toBe(413)
    expect((await call('GET', '/api/food')).status).toBe(401)
  })
  it('stores text the database would refuse without what it refuses', async () => {
    await put(ann, { id: 'main', over: 0, doc: { items: { a: { t: 1, name: 'pie\0 \ud83d' } } } })
    expect((await call('GET', '/api/food?ids=main', { cookie: ann })).body.docs.main.doc.items.a.name).toBe('pie \ufffd')
  })
  it('is emptied by "Reset everything", also from an app that knows no food', async () => {
    await put(ann, { id: '2026-12', over: 0, doc: { items: { old: { t: 5 }, later: { t: 50 } } } })
    await put(bo, { id: '2026-12', over: 0, doc: doc('bo', 5) })
    await call('PUT', '/api/data', { cookie: ann, body: { state: { workouts: [] } } })
    await call('PUT', '/api/data', { cookie: ann, body: { state: { workouts: [], resetAt: 10 } } })
    expect((await call('GET', '/api/food?ids=2026-12', { cookie: ann })).body.docs['2026-12'].doc).toEqual({ items: { later: { t: 50 } } })
    expect((await call('GET', '/api/food?ids=2026-12', { cookie: bo })).body.docs['2026-12'].doc).toEqual(doc('bo', 5))
  })
  it('still resets the training when the food cannot be reached', async () => {
    await call('PUT', '/api/data', { cookie: ann, body: { state: { workouts: [] } } })
    be.food = async () => { throw new BackendError(503) }
    expect((await call('PUT', '/api/data', { cookie: ann, body: { state: { workouts: [], resetAt: 10 } } })).status).toBe(200)
  })
})

describe('a product by its barcode', () => {
  it('is looked up for members only, and says when the database did not answer', async () => {
    const asked = []
    const products = async codes => { asked.push(codes); if (codes[0] === '99999999') throw new Error('down'); return codes[0] === '0068100084245' ? { name: 'Peanut butter' } : null }
    app = createApp({ backend: be, products })
    const get = (q, cookie) => call('GET', '/api/food/product' + q, { cookie })
    expect((await get('?code=0068100084245')).status).toBe(401)
    const ann = await login('a@x.test', 'correct horse')
    expect((await get('?code=0068100084245', ann)).body).toEqual({ product: { name: 'Peanut butter' } })
    expect((await get('?code=11111111', ann)).body).toEqual({ product: null })
    expect((await get('?code=../me', ann)).status).toBe(400)
    const down = await get('?code=99999999', ann)
    expect([down.status, down.body.code]).toEqual([502, 'lookup-failed'])
    const c = be.mint('C')
    expect((await get('?code=0068100084245', cookieOf(c))).status).toBe(401)
    expect(asked).toEqual([['0068100084245'], ['11111111'], ['99999999']])
  })
})
