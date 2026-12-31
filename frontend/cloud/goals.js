// Goals for the hosted app. The phone sends what somebody did, and it is applied here to the newest
// documents, so two people changing the same goal at once are both kept. Who may see or save a
// document is decided by the database (schema.sql), not here.
import { runCommand } from '../src/lib/goals/commands.js'
import { storable } from './save.js'

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const STATUS = { missing: 404, changed: 409, 'not-allowed': 403, invalid: 400 }

/** `load()` reads everything the person may see, `save(docs)` answers whether all were saved. */
export async function runGoals({ load, save, me, now }, cmd) {
  if (![cmd.id, cmd.goal, cmd.review].every(x => x === undefined || UUID.test(x))) return [400, { error: 'invalid', code: 'invalid' }]
  // Another save can land between the read and this one; it is then applied to what is there now.
  for (let i = 0; i < 4; i++) {
    const world = await load()
    const did = runCommand(world, storable(cmd), { me, now })
    if (!did.ok) return [STATUS[did.why], { error: did.why, code: did.why, ...(did.why === 'changed' ? { me, ...world } : {}) }]
    if (!did.writes.length) return [200, { me, ...world }]
    if (await save(did.writes)) return [200, { me, ...await load() }]
  }
  return null
}
