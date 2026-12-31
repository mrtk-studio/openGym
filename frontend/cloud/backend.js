// The Supabase-compatible backend over plain fetch: sign-in (/auth/v1) and the functions of
// schema.sql (/rest/v1/rpc). Everything runs as the signed-in person, with the publishable key;
// there is no service key anywhere.

/** `status` 503 means the backend could not answer: never a reason to sign anyone out. */
export class BackendError extends Error {
  constructor(status, code, retryAfter) { super(code || 'backend'); this.status = status; this.code = code; this.retryAfter = retryAfter }
}

export function createBackend({ url, key, fetch: doFetch = fetch, timeout = 15000 }) {
  const base = String(url).replace(/\/+$/, '')
  async function call(path, { method = 'POST', token, body } = {}) {
    let r
    try {
      r = await doFetch(base + path, {
        method,
        headers: { apikey: key, 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(timeout)
      })
    } catch { throw new BackendError(503, 'unreachable') }
    const text = await r.text().catch(() => '')
    let data = null
    try { data = text ? JSON.parse(text) : null } catch { if (r.ok) throw new BackendError(503, 'bad-answer') }
    if (r.ok) return data
    const code = data?.error_code || data?.code || data?.error
    if (r.status === 429) throw new BackendError(429, 'locked', Number(r.headers.get('retry-after')) || 60)
    throw new BackendError(r.status >= 500 ? 503 : r.status, String(code || 'refused'))
  }
  const session = s => {
    if (!s?.access_token || !s?.refresh_token) throw new BackendError(503, 'bad-answer')
    return { access: s.access_token, refresh: s.refresh_token }
  }
  const rpc = (name, token, body = {}) => call('/rest/v1/rpc/' + name, { token, body })
  return {
    signIn: async (email, password) => session(await call('/auth/v1/token?grant_type=password', { body: { email, password } })),
    refresh: async refresh => session(await call('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: refresh } })),
    signOut: (token, scope) => call('/auth/v1/logout?scope=' + scope, { token }),
    setPassword: (token, current, password) => call('/auth/v1/user', { method: 'PUT', token, body: { password, current_password: current } }),
    me: token => rpc('og_me', token),
    load: token => rpc('og_load', token),
    rev: token => rpc('og_rev', token),
    save: (token, cur, doc) => rpc('og_save', token, { p_over: cur?._rev || 0, p_over_wid: cur?._wid ?? null, p_rev: doc._rev, p_wid: doc._wid, p_doc: doc }),
    food: token => rpc('og_food', token),
    foodLoad: (token, ids) => rpc('og_food_load', token, { p_ids: ids }),
    foodSave: (token, id, over, rev, doc) => rpc('og_food_save', token, { p_id: id, p_over: over, p_rev: rev, p_doc: doc }),
    goals: token => rpc('og_goals', token),
    goalsSave: (token, docs) => rpc('og_goals_save', token, { p_docs: docs })
  }
}
