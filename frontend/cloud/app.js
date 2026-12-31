// The part of openGym's api that the hosted web app needs, on a Supabase-compatible backend
// (docs/CLOUD.md): sign in, who am I, the profile document, the food diary
// and the goals. Same routes and answers as api/server.js (which has no goals), so the app talks
// to it unchanged. What is missing is left out of /api/config,
// which is how the app knows not to offer it.
import { gunzipSync, gzipSync } from 'node:zlib'
import { badFood, foodIds, FOOD_ID, nextFoodRev, pruneFood } from '../../api/food-docs.js'
import { createProducts, productCodes } from '../../api/food-products.js'
import { passwordProblem } from '../../api/password.js'
import { BackendError } from './backend.js'
import { runGoals } from './goals.js'
import { badState, forClient, isConflict, nextState, storable } from './save.js'

const MAX_BODY = 5 * 1024 * 1024
const COOKIE = '__Host-og_session'
const COOKIE_DAYS = 90

class Refusal extends Error {
  constructor(status, body) { super(body.error); this.status = status; this.body = body }
}
const NOT_SIGNED_IN = () => new Refusal(401, { error: 'not signed in' })

// What the backend says of a session that is over. Two renewals at once, or a key that was changed,
// is refused too, and must not sign anyone out.
const SESSION_OVER = new Set(['refresh_token_not_found', 'refresh_token_already_used', 'session_not_found', 'session_expired', 'user_not_found', 'user_banned'])

const cookie = (value, age) => `${COOKIE}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`
const sessionCookie = s => cookie(`${s.access}~${s.refresh}`, COOKIE_DAYS * 86400)
const NO_SESSION = cookie('', 0)

function readCookie(req) {
  for (const part of (req.headers.get('cookie') || '').split(';')) {
    const [k, v = ''] = part.trim().split('=')
    const [access, refresh] = v.split('~')
    if (k === COOKIE && access && refresh) return { access, refresh }
  }
  return null
}
// Only read here: the backend is what checks the signature, in the call each of these comes with.
function claims(jwt) {
  try { return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()) || {} } catch { return {} }
}
const expiresAt = jwt => (Number(claims(jwt).exp) || 0) * 1000
const userOf = s => claims(s.access).sub

// A request that changes something has to come from the app's own pages (csrfOk in api/server.js).
function sameOrigin(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return true
  const site = req.headers.get('sec-fetch-site')
  if (site) return site === 'same-origin' || site === 'none'
  const origin = req.headers.get('origin')
  if (!origin) return true
  try { return new URL(origin).host === (req.headers.get('x-forwarded-host') || req.headers.get('host') || new URL(req.url).host) } catch { return false }
}

async function readBody(req) {
  if (!/^application\/json\s*(;|$)/i.test(req.headers.get('content-type') || '')) throw new Refusal(415, { error: 'content-type must be application/json' })
  let raw = Buffer.from(await req.arrayBuffer())
  if (raw.length > MAX_BODY) throw new Refusal(413, { error: 'body too large' })
  if (!raw.length) return {}
  const enc = (req.headers.get('content-encoding') || '').trim().toLowerCase()
  if (enc === 'gzip') {
    try { raw = gunzipSync(raw, { maxOutputLength: MAX_BODY }) }
    catch (e) { throw e.code === 'ERR_BUFFER_TOO_LARGE' ? new Refusal(413, { error: 'body too large' }) : new Refusal(400, { error: 'invalid gzip' }) }
  } else if (enc && enc !== 'identity') throw new Refusal(415, { error: 'content-encoding must be gzip or none' })
  let body
  try { body = JSON.parse(raw.toString('utf8')) } catch { throw new Refusal(400, { error: 'invalid json' }) }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Refusal(400, { error: 'invalid json' })
  return body
}

function answer(req, status, body, cookies = []) {
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store', Vary: 'Cookie, Accept-Encoding' })
  for (const c of cookies) headers.append('Set-Cookie', c)
  let out = JSON.stringify(body)
  // A long history is megabytes, and a function's answer is capped at 4.5 MB.
  if (out.length > 1024 && /\bgzip\b/.test(req.headers.get('accept-encoding') || '')) {
    out = gzipSync(out)
    headers.set('Content-Encoding', 'gzip')
  }
  return new Response(out, { status, headers })
}

export function createApp({ backend, now = Date.now, products = createProducts() }) {
  /* The session of one request: renewed when its access token is about to run out, in which case
     the answer carries the new cookie. Only a refusal ends it; a backend that cannot answer is a
     503, so the app keeps its copy and says it is offline. */
  async function open(req, ctx) {
    let s = readCookie(req)
    if (!s) return null
    if (expiresAt(s.access) - now() < 60000) {
      try { s = await backend.refresh(s.refresh) }
      catch (e) {
        if (!SESSION_OVER.has(e.code)) throw new Refusal(503, { error: 'the server is busy', code: 'busy' })
        ctx.cookies = [NO_SESSION]
        return null
      }
      ctx.cookies = [sessionCookie(s)]
    }
    return s
  }
  async function need(req, ctx) {
    const s = await open(req, ctx)
    if (!s) throw NOT_SIGNED_IN()
    return s
  }
  // Runs a call as the person signed in. Refused means the session was ended, or was never a member's.
  const asMe = async p => {
    try { return await p } catch (e) { if (e.status === 401 || e.status === 403) throw NOT_SIGNED_IN(); throw e }
  }
  const publicUser = u => ({ id: u.id, name: u.name, admin: false })
  const loadDoc = async s => {
    const { rev, wid, doc } = await asMe(backend.load(s.access))
    if (rev && (!doc || typeof doc !== 'object')) throw new Refusal(503, { error: 'state unreadable' })
    // The row's own number and write id count: a day put back by hand still holds its old ones.
    return rev ? { ...doc, _rev: rev, _wid: wid } : null
  }
  const whoAmI = async s => {
    const me = await asMe(backend.me(s.access))
    if (!me?.id) throw NOT_SIGNED_IN()
    return me
  }

  const routes = {
    'GET /api/health': async () => [200, { ok: true }],

    'GET /api/config': async (req, ctx) => {
      const s = await open(req, ctx)
      return [200, {
        cloud: true, invite_only: true, allow_guest: false, password_login: true, signed_in: !!s,
        ...(s ? { gzip_body: true, coach: null } : {})
      }]
    },

    'GET /api/me': async (req, ctx) => [200, { user: publicUser(await whoAmI(await need(req, ctx))) }],

    'POST /api/login/password': async (req, ctx) => {
      const body = await readBody(req)
      const wrong = new Refusal(401, { error: 'wrong name or password', code: 'bad-credentials' })
      const email = typeof body.name === 'string' ? body.name.normalize('NFKC').trim().toLowerCase() : ''
      if (!email.includes('@') || typeof body.password !== 'string' || !body.password) throw wrong
      let s
      try { s = await backend.signIn(email, body.password) }
      catch (e) { throw e.code === 'invalid_credentials' ? wrong : e }
      const me = await backend.me(s.access)
      if (!me?.id) {
        await backend.signOut(s.access, 'local').catch(() => {})
        throw new Refusal(403, { error: 'this account has no access', code: 'disabled' })
      }
      ctx.cookies = [sessionCookie(s)]
      return [200, { user: publicUser(me) }]
    },

    'POST /api/logout': async (req, ctx) => signOut(req, ctx, 'local'),
    'POST /api/logout/all': async (req, ctx) => signOut(req, ctx, 'global'),

    'GET /api/account/password': async (req, ctx) => {
      const me = await whoAmI(await need(req, ctx))
      return [200, { set: true, setAt: null, passkeys: 0, name: me.email, nameTaken: false, email: me.email }]
    },
    'POST /api/account/password': async (req, ctx) => {
      const me = await whoAmI(await need(req, ctx))
      const body = await readBody(req)
      const problem = passwordProblem(body.next, me.name)
      if (problem) throw new Refusal(400, { error: 'choose another password', code: problem })
      const wrong = new Refusal(403, { error: 'the current password is wrong', code: 'current-wrong' })
      if (typeof body.current !== 'string' || !body.current) throw wrong
      let s
      try { s = await backend.signIn(me.email, body.current) }
      catch (e) { throw e.code === 'invalid_credentials' ? wrong : e }
      try { await backend.setPassword(s.access, body.current, body.next) }
      catch (e) {
        await backend.signOut(s.access, 'local').catch(() => {})
        if (/weak|same_password/.test(e.code || '')) throw new Refusal(400, { error: 'choose another password', code: 'too-common' })
        throw e
      }
      await backend.signOut(s.access, 'others')
      ctx.cookies = [sessionCookie(s)]
      return [200, { ok: true }]
    },

    'GET /api/data': async (req, ctx) => {
      const doc = await loadDoc(await need(req, ctx))
      return [200, { state: forClient(doc), rev: doc?._rev || 0 }]
    },
    'GET /api/data/rev': async (req, ctx) => {
      const { rev, wid } = await asMe(backend.rev((await need(req, ctx)).access))
      return [200, { rev: rev || 0, ...(wid ? { wid } : {}) }]
    },
    'PUT /api/data': async (req, ctx) => {
      const s = await need(req, ctx)
      const body = await readBody(req)
      const bad = badState(body.state)
      if (bad) throw new Refusal(400, { error: bad })
      // Another write can land between the read and the save; the save then says so, and it is
      // read again. A push that names what it read becomes the 409 it would have been.
      for (let i = 0; i < 4; i++) {
        const cur = await loadDoc(s)
        if (isConflict(cur, body)) return [409, { error: 'conflict', rev: cur?._rev || 0, state: forClient(cur) }]
        const next = nextState(cur, storable(body.state), { baseRev: body.baseRev ?? null, stamped: body.stamped === true })
        if (await asMe(backend.save(s.access, cur, next.doc))) {
          if ((Number(next.doc.resetAt) || 0) > (Number(cur?.resetAt) || 0)) await resetFood(s, Number(next.doc.resetAt))
          return [200, next.body]
        }
      }
      throw new Refusal(503, { error: 'the server is busy', code: 'busy' })
    },

    // The revision of every food document, or, asked for by name, the documents.
    'GET /api/food': async (req, ctx) => {
      const s = await need(req, ctx)
      const ids = new URL(req.url).searchParams.get('ids')
      return [200, { docs: await asMe(ids === null ? backend.food(s.access) : backend.foodLoad(s.access, foodIds(ids))) || {} }]
    },
    'PUT /api/food': async (req, ctx) => {
      const s = await need(req, ctx)
      const { id, over, doc } = await readBody(req)
      if (!FOOD_ID.test(id) || !Number.isSafeInteger(over) || over < 0) throw new Refusal(400, { error: 'invalid food' })
      const bad = badFood(doc)
      if (bad) throw new Refusal(bad === 'too large' ? 413 : 400, { error: bad })
      const rev = nextFoodRev(over, now())
      if (await asMe(backend.foodSave(s.access, id, over, rev, storable(doc)))) return [200, { rev }]
      const cur = (await asMe(backend.foodLoad(s.access, [id])))?.[id]
      return [409, { error: 'conflict', rev: cur?.rev || 0, doc: cur?.doc || { items: {} } }]
    },

    'GET /api/goals': async (req, ctx) => {
      const s = await need(req, ctx)
      return [200, { me: userOf(s), ...await asMe(backend.goals(s.access)) }]
    },
    // One thing somebody did to a goal or a review (src/lib/goals/commands.js).
    'POST /api/goals': async (req, ctx) => {
      const s = await need(req, ctx)
      const done = await runGoals({
        load: () => asMe(backend.goals(s.access)), save: docs => asMe(backend.goalsSave(s.access, docs)), me: userOf(s), now: now()
      }, await readBody(req))
      if (!done) throw new Refusal(503, { error: 'the server is busy', code: 'busy' })
      return done
    },

    // A packaged product by its barcode: `null` when the database has none.
    'GET /api/food/product': async (req, ctx) => {
      const s = await need(req, ctx)
      const codes = productCodes(new URL(req.url).searchParams)
      if (!codes.length) throw new Refusal(400, { error: 'invalid barcode' })
      await whoAmI(s)
      try { return [200, { product: await products(codes) }] }
      catch (e) { console.error('cloud api product lookup', e?.name); throw new Refusal(502, { error: 'the product database did not answer', code: 'lookup-failed' }) }
    },

    // The app reports a running workout here for the self-hosted admin page. Nobody reads it.
    'POST /api/activity': async () => [200, { ok: true }]
  }

  /* "Reset everything" empties the food too, also when the app that did it is from before food. Apps
     that know food drop the same items themselves, so what is left behind here is no failed reset. */
  async function resetFood(s, resetAt) {
    try {
      for (const [id, { rev, doc }] of Object.entries(await backend.foodLoad(s.access, Object.keys(await backend.food(s.access))))) {
        const kept = pruneFood(doc, resetAt)
        if (kept) await backend.foodSave(s.access, id, rev, nextFoodRev(rev, now()), kept)
      }
    } catch (e) { console.error('cloud api food reset', e?.code || e?.name) }
  }

  async function signOut(req, ctx, scope) {
    // "Everywhere" that did not happen is said, or a lost phone stays signed in unnoticed.
    if (scope === 'global') await asMe(backend.signOut((await need(req, ctx)).access, scope))
    const s = scope === 'global' ? null : await open(req, ctx)
    if (s) {
      try { await backend.signOut(s.access, scope) }
      catch (e) { if (e.status === 503 || e.status === 429) throw new Refusal(503, { error: 'the server is busy', code: 'busy' }) }
    }
    ctx.cookies = [NO_SESSION]
    return [200, { ok: true }]
  }

  return async function handle(req, path = new URL(req.url).pathname) {
    const ctx = { cookies: [] }
    try {
      const route = routes[`${req.method} ${path}`]
      if (!route) return answer(req, 404, { error: 'not found' })
      if (!sameOrigin(req)) return answer(req, 403, { error: 'cross-origin request refused' })
      const [status, body] = await route(req, ctx)
      return answer(req, status, body, ctx.cookies)
    } catch (e) {
      if (e instanceof Refusal) return answer(req, e.status, e.body, ctx.cookies)
      if (e instanceof RangeError) return answer(req, 400, { error: 'invalid state' }, ctx.cookies)
      if (e instanceof BackendError && e.status === 429) return answer(req, 429, { error: 'too many attempts', code: 'locked', retryAfter: e.retryAfter }, ctx.cookies)
      // The code only: nothing a person typed or stored goes to the log.
      console.error('cloud api', req.method, path, e instanceof BackendError ? `${e.status} ${e.code}` : e?.name)
      return answer(req, 503, { error: 'the server could not answer', code: 'busy' }, ctx.cookies)
    }
  }
}
