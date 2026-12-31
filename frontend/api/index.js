// The one Vercel function of the hosted web app: vercel.json sends every /api/* request here.
import { createApp } from '../cloud/app.js'
import { createBackend } from '../cloud/backend.js'

const { CLOUD_URL, CLOUD_KEY } = process.env
const handle = CLOUD_URL && CLOUD_KEY ? createApp({ backend: createBackend({ url: CLOUD_URL, key: CLOUD_KEY }) }) : null

export default {
  fetch(req) {
    if (!handle) return Response.json({ error: 'not configured' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
    const url = new URL(req.url)
    const rest = url.searchParams.get('og_path')
    return handle(req, rest == null ? url.pathname : '/api/' + rest)
  }
}
