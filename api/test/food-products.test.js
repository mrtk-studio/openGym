import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProducts, productCodes, productFrom } from '../food-products.js';

const peanut = { product_name: "Beurre d'arachide", product_name_en: 'Smooth Peanut Butter', product_name_fr: "Beurre d'arachide", brands: 'Kraft, Kraft Heinz', serving_quantity: '15', serving_quantity_unit: 'g', product_quantity: 1000, product_quantity_unit: 'g', nutrition_data_per: 'serving',
  nutriments: { 'energy-kcal_100g': 600, proteins_100g: 20, carbohydrates_100g: 26.6666666, fat_100g: 53.3, sugars_100g: 13.3, 'saturated-fat_100g': 10, sodium_100g: 0.4333 } };

test('a product becomes a food with its serving and its package', () => {
  assert.deepEqual(productFrom(peanut), {
    name: 'Smooth Peanut Butter', nameFr: "Beurre d'arachide", brand: 'Kraft',
    v: { kcal: 600, protein: 20, carbs: 26.667, fat: 53.3, fibre: null, sugar: 13.3, satFat: 10, sodium: 433.3 },
    units: [{ en: '1 serving (15 g)', fr: '1 portion (15 g)', g: 15 }, { en: '1 package (1000 g)', fr: '1 emballage (1000 g)', g: 1000 }]
  });
});

test('a drink is measured in mL', () => {
  const p = productFrom({ product_name: 'Milk', serving_quantity: 250, serving_quantity_unit: 'ml', nutriments: { 'energy-kcal_100g': 48 } });
  assert.equal(p.ml, 1);
  assert.equal(p.units[0].en, '1 serving (250 mL)');
});

test('values only given per serving are worked out, energy in kJ and salt too', () => {
  const p = productFrom({ product_name: 'Bar', serving_quantity: 50, nutriments: { energy_serving: 836.8, proteins_serving: 10, salt_100g: 1 } });
  assert.deepEqual([p.v.kcal, p.v.protein, p.v.sodium], [400, 20, 400]);
  const q = productFrom({ product_name: 'Bar', nutriments: { 'energy-kcal_serving': 200 } });
  assert.equal(q.v.kcal, null, 'nobody knows how much a serving is');
  assert.deepEqual(q.units, []);
});

test('what cannot be is unknown, never a number', () => {
  const v = n => productFrom({ product_name: 'X', nutriments: n }).v;
  assert.equal(v({ 'energy-kcal_100g': 2252 }).kcal, null, 'kJ typed as kcal');
  assert.equal(v({ 'energy-kcal_100g': 0, fat_100g: 50 }).kcal, null);
  assert.equal(v({ 'energy-kcal_100g': 0 }).kcal, 0, 'water');
  assert.equal(v({ proteins_100g: 130 }).protein, null);
  for (const x of [-1, 'abc', '', NaN, null, {}]) assert.equal(v({ proteins_100g: x }).protein, null, String(x));
});

test('a nameless product without calories is no answer', () => {
  for (const p of [null, undefined, {}, { brands: 'Kraft' }, { product_name: '  ', nutriments: { fat_100g: 1 } }]) assert.equal(productFrom(p), null);
  assert.equal(productFrom({ product_name: 'New thing' }).v.kcal, null, 'its name still helps with the label');
});

test('a product known by its brand alone goes by its brand', () => {
  const p = productFrom({ brands: 'Kraft', nutriments: { 'energy-kcal_100g': 100 } });
  assert.deepEqual([p.name, p.brand], ['Kraft', undefined]);
  assert.equal(productFrom({ nutriments: { 'energy-kcal_100g': 100 } }), null);
});

test('only barcodes are looked up', () => {
  assert.deepEqual(productCodes(new URLSearchParams('code=0068100084245&code=06827465&code=12345678&code=../x')), ['0068100084245', '06827465']);
  assert.deepEqual(productCodes(new URLSearchParams('code=1/../2&code=')), []);
});

const answers = map => { const urls = []; return { urls, fetch: async url => { urls.push(url); const a = map[/product\/(\d+)/.exec(url)[1]] ?? { status: 404, body: { status: 0 } }; if (a instanceof Error) throw a; return { status: a.status, json: async () => { if (a.body === undefined) throw new SyntaxError('html'); return a.body; } }; } }; };
const ok = product => ({ status: 200, body: { status: 1, product } });

test('the second number is tried when the first is unknown, and answers are kept', async () => {
  let clock = 0;
  const web = answers({ '06827465': ok(peanut) });
  const lookUp = createProducts({ fetch: web.fetch, now: () => clock });
  assert.equal((await lookUp(['0068274000065', '06827465'])).brand, 'Kraft');
  await lookUp(['0068274000065', '06827465']);
  assert.equal(web.urls.length, 2);
  assert.match(web.urls[0], /^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/0068274000065\.json\?fields=/);
  clock = 11 * 60000;
  await lookUp(['0068274000065']);
  assert.equal(web.urls.length, 3, 'a product added since is found');
});

test('a database that does not answer is an error, not "not found", and is not kept', async () => {
  const map = { 11111111: { status: 503 }, 22222222: { status: 200 }, 33333333: new Error('timeout'), 44444444: { status: 404, body: undefined }, 55555555: { status: 404, body: {} } };
  const lookUp = createProducts({ fetch: answers(map).fetch });
  for (const c of Object.keys(map)) await assert.rejects(lookUp([c]), c);
  map[33333333] = ok(peanut);
  assert.ok(await lookUp(['33333333']));
});

test('the database is spared a flood', async () => {
  let clock = 0;
  const web = answers({});
  const lookUp = createProducts({ fetch: web.fetch, now: () => clock });
  for (let i = 0; i < 80; i++) await lookUp([String(10000000 + i)]);
  await assert.rejects(lookUp(['20000000']));
  assert.equal(web.urls.length, 80);
  clock = 61000;
  assert.equal(await lookUp(['20000000']), null);
});
