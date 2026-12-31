/* The food diary's documents on the self-hosted server: one file each beside the profile's, written
   only over the revision the sender read, emptied by "Reset everything". Real server.js in a child. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';

const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = crypto.randomBytes(32).toString('hex');
const UID = 'u_food_1';

function mintSession(uid, sv = 0) {
  const payload = `${uid}:${Date.now() + 86400000}:${sv}`;
  return payload + '.' + crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
}
const OTHER = 'u_food_10';
const headers = (uid = UID) => ({ Cookie: `gymsid=${mintSession(uid)}`, 'Content-Type': 'application/json' });

async function startServer(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-food-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({
    users: [UID, OTHER].map(id => ({ id, name: id, created: new Date().toISOString() })), creds: [], subs: [], invites: []
  }));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN: 'http://localhost:8080', RP_ID: 'localhost' }
  });
  const h = { log: '', dataDir };
  child.stdout.on('data', d => h.log += d);
  child.stderr.on('data', d => h.log += d);
  t.after(() => { child.kill('SIGKILL'); fs.rmSync(dataDir, { recursive: true, force: true }); });
  h.port = await boundPort(child, () => h.log);
  h.api = `http://127.0.0.1:${h.port}`;
  return h;
}

const doc = (id, t = 1) => ({ items: { [id]: { t, name: id } } });

test('food is stored per profile, over what was read, and emptied by a reset', async t => {
  const h = await startServer(t);
  const call = async (method, url, body, uid) => {
    const r = await fetch(h.api + url, { method, headers: headers(uid), ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: r.status, body: await r.json() };
  };
  assert.deepEqual((await call('GET', '/api/food')).body, { docs: {} });
  const { rev } = (await call('PUT', '/api/food', { id: '2026-12', over: 0, doc: doc('egg', 5) })).body;
  assert.ok(rev > 0);
  await call('PUT', '/api/food', { id: 'main', over: 0, doc: doc('later', 50) }, UID);
  // OTHER's id starts with UID: one profile's files must not be taken for the other's.
  await call('PUT', '/api/food', { id: '2026-12', over: 0, doc: doc('other', 5) }, OTHER);
  assert.deepEqual(Object.keys((await call('GET', '/api/food')).body.docs).sort(), ['2026-12', 'main']);
  assert.deepEqual((await call('GET', '/api/food?ids=2026-12')).body, { docs: { '2026-12': { rev, doc: doc('egg', 5) } } });

  const refused = await call('PUT', '/api/food', { id: '2026-12', over: 0, doc: doc('b') });
  assert.deepEqual([refused.status, refused.body.rev, refused.body.doc], [409, rev, doc('egg', 5)]);
  for (const body of [{ id: '../db', over: 0, doc: doc('a') }, { id: 'main', over: 0, doc: [] }, { id: 'main', doc: doc('a') }]) assert.equal((await call('PUT', '/api/food', body)).status, 400);
  assert.equal((await fetch(h.api + '/api/food')).status, 401);

  await call('PUT', '/api/data', { state: { workouts: [], routines: [], resetAt: 10 } });
  assert.deepEqual((await call('GET', '/api/food?ids=2026-12,main')).body.docs['2026-12'].doc, { items: {} });
  assert.deepEqual((await call('GET', '/api/food?ids=main')).body.docs.main.doc, doc('later', 50));
  assert.deepEqual((await call('GET', '/api/food?ids=2026-12', null, OTHER)).body.docs['2026-12'].doc, doc('other', 5));

  fs.writeFileSync(path.join(h.dataDir, `food-${UID}.main.json`), '{ broken');
  assert.equal((await call('PUT', '/api/food', { id: 'main', over: 0, doc: doc('a') })).status, 503);
  assert.equal(fs.readFileSync(path.join(h.dataDir, `food-${UID}.main.json`), 'utf8'), '{ broken');
});
