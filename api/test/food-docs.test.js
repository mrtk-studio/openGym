import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOOD_ID, MAX_FOOD_BYTES, badFood, foodIds, nextFoodRev, pruneFood } from '../food-docs.js';

test('only a month or main names a food document', () => {
  for (const id of ['main', '2026-12', '2027-01']) assert.ok(FOOD_ID.test(id), id);
  for (const id of ['', 'Main', '2026-13', '2026-1', '1999-01', '../x', '2026-12/..', 'main\n']) assert.ok(!FOOD_ID.test(id), id);
  assert.deepEqual(foodIds('main,2026-12,2026-12,nope'), ['main', '2026-12']);
  assert.deepEqual(foodIds(null), []);
});

test('a document is a map of items that each say when they were edited', () => {
  assert.equal(badFood({ items: {} }), null);
  assert.equal(badFood({ items: { a1: { t: 1, kind: 'something newer' } } }), null);
  for (const doc of [null, [], {}, { items: [] }, { items: { a: null } }, { items: { a: { name: 'x' } } }, { items: { a: { t: '1' } } }, { items: { ['a'.repeat(200)]: { t: 1 } } }, { items: JSON.parse('{"__proto__":{"t":1}}') }]) {
    assert.equal(badFood(doc), 'invalid food', JSON.stringify(doc));
  }
  assert.equal(badFood({ items: { a: { t: 1, name: 'é'.repeat(MAX_FOOD_BYTES / 2) } } }), 'too large');
});

test('a reset keeps only what was edited after it', () => {
  const doc = { items: { old: { t: 5 }, new: { t: 6 } } };
  assert.deepEqual(pruneFood(doc, 5), { items: { new: { t: 6 } } });
  assert.equal(pruneFood(doc, 4), null, 'nothing to change');
});

test('a revision never repeats, even after the documents were emptied', () => {
  assert.equal(nextFoodRev(0, 1000), 1000);
  assert.equal(nextFoodRev(1000, 1000), 1001);
  assert.equal(nextFoodRev(2000, 1000), 2001);
});
