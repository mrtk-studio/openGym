// A routine a trainer assigns is written in the trainer's weight unit; the member's copy has to be
// in theirs (trainers/units.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { routineInUnitOf } from '../trainers/units.js';

const FRONT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'frontend', 'src', 'lib', 'units.js');
const routine = {
  name: 'Full body', ex: [
    { id: 'bench', mode: 'reps', sets: 3, reps: 5, weight: 135, inc: 5, backoffStep: 10, warmup: [{ weight: 45, reps: 10 }, { pct: 50, reps: 5 }], pyramidWeight: [95, 0, 135] },
    { id: 'plank', mode: 'time', sec: 60, inc: 5 },
    { id: 'curl', mode: 'reps', inc: 0.25, weight: 0 },
    { id: 'pullup' },
  ],
};

test('every weight of the copy is in the member\'s unit, and the trainer\'s own routine is left alone', () => {
  const before = structuredClone(routine);
  const [bench, plank, curl, pullup] = routineInUnitOf(routine, { unit: 'lb' }, { unit: 'kg' }).ex;
  assert.equal(bench.weight, 61.25);
  assert.equal(bench.inc, 2.5);                            // the usual step, not 2.27
  assert.equal(bench.backoffStep, 5);
  assert.deepEqual(bench.warmup, [{ weight: 20.5, reps: 10 }, { pct: 50, reps: 5 }]);
  assert.deepEqual(bench.pyramidWeight, [43, 0, 61.25]);   // 0 is "no plan for this set"
  assert.equal(bench.sets, 3); assert.equal(bench.reps, 5);
  assert.equal(plank.inc, 5);                              // seconds, not a load
  assert.equal(curl.inc, 0.1);
  assert.deepEqual(pullup, { id: 'pullup' });
  assert.deepEqual(routine, before);
});

test('the same unit changes nothing, and a profile without one counts as kg', () => {
  assert.deepEqual(routineInUnitOf(routine, { unit: 'lb' }, { unit: 'lb' }), routine);
  assert.deepEqual(routineInUnitOf(routine, {}, { unit: 'kg' }), routine);
  assert.equal(routineInUnitOf({ ex: [{ id: 'x', weight: 60 }] }, {}, { unit: 'lb' }).ex[0].weight, 132.5);
});

test('an exercise either side shows in a unit of its own converts exactly', () => {
  const r = { ex: [{ id: 'db', weight: 35 }] };
  assert.equal(routineInUnitOf(r, { unit: 'kg' }, { unit: 'lb', exUnit: { db: { unit: 'kg' } } }).ex[0].weight, 77.1618);
  assert.equal(routineInUnitOf({ ex: [{ id: 'db', weight: 20.4117 }] }, { unit: 'kg', exUnit: { db: { unit: 'lb' } } }, { unit: 'lb' }).ex[0].weight, 45);
});

test('it converts the way the app does when a profile changes its unit', async t => {
  if (!fs.existsSync(FRONT)) return t.skip('no frontend next to the api');
  const { convertStateUnit } = await import(FRONT);
  for (const [from, to] of [['kg', 'lb'], ['lb', 'kg']]) for (const exUnit of [undefined, { bench: { unit: from } }, { bench: { unit: to } }]) {
    for (const w of [0.5, 2.5, 7.3, 20, 45, 62.5, 135, 225, 301.75]) for (const inc of [0.1, 0.25, 0.5, 1, 1.25, 2, 2.5, 3, 5, 10, 20]) {
      const r = { name: 'R', ex: [{ ...routine.ex[0], weight: w, inc, backoffStep: inc, pyramidWeight: [w, 0] }, routine.ex[1]] };
      const S = { unit: from, routines: [r], ...(exUnit ? { exUnit } : {}) };
      assert.deepEqual(routineInUnitOf(r, S, { unit: to, ...(exUnit ? { exUnit } : {}) }), convertStateUnit(S, to).routines[0]);
    }
  }
});
