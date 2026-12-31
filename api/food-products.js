// Packaged products by barcode, from Open Food Facts (docs/FORK_ARCHITECTURE.md, "Food diary").
// Only the barcode is sent. Everyone on a server shares its answers and the database's limit of 100
// reads a minute. Shared by server.js, the hosted web app (frontend/cloud/app.js) and a phone app
// without a server (frontend/src/lib/food/products.ts).

const HOST = 'https://world.openfoodfacts.org/api/v2/product/';
const FIELDS = ['product_name', 'product_name_en', 'product_name_fr', 'brands', 'product_quantity', 'product_quantity_unit',
  'serving_quantity', 'serving_quantity_unit', 'nutrition_data_per', 'nutriments'].join(',');
const TIMEOUT_MS = 8000;
const KEEP_MS = 24 * 3600000, KEEP_MISS_MS = 10 * 60000, KEEP_MAX = 500;
const PER_MINUTE = 80;

/** The barcodes asked for: the same product's long and short number at most. */
export const productCodes = params => [...new Set(params.getAll('code'))].filter(c => /^\d{8,14}$/.test(c)).slice(0, 2);

const text = (x, max = 120) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const num = x => { const n = typeof x === 'string' && x.trim() ? Number(x) : x; return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null; };
const round = n => Math.round(n * 1000) / 1000;
const quantity = (x, max) => { const n = num(x); return n && n <= max ? round(n) : null; };

// Ours, theirs, what one of theirs is in ours, and the most 100 g can hold.
const VALUES = [['kcal', 'energy-kcal', 1, 950], ['protein', 'proteins', 1, 100.5], ['carbs', 'carbohydrates', 1, 100.5], ['fat', 'fat', 1, 100.5],
  ['fibre', 'fiber', 1, 100.5], ['sugar', 'sugars', 1, 100.5], ['satFat', 'saturated-fat', 1, 100.5], ['sodium', 'sodium', 1000, 40000]];

/** A product as the diary keeps a food, or null when there is nothing to show. People type these in, so a value that cannot be is unknown. */
export function productFrom(p) {
  if (!p || typeof p !== 'object') return null;
  const n = p.nutriments && typeof p.nutriments === 'object' ? p.nutriments : {};
  const serving = quantity(p.serving_quantity, 2000), pack = quantity(p.product_quantity, 3000);
  const per100 = key => {
    const direct = num(n[key + '_100g']);
    if (direct !== null) return direct;
    const each = num(n[key + '_serving']);
    return each !== null && serving ? each * 100 / serving : null;
  };
  const v = Object.fromEntries(VALUES.map(([ours, theirs, k, most]) => {
    let x = per100(theirs);
    if (x === null && ours === 'kcal') { const kj = per100('energy'); x = kj === null ? null : kj / 4.184; }
    if (x === null && ours === 'sodium') { const salt = per100('salt'); x = salt === null ? null : salt / 2.5; }
    return [ours, x === null || x * k > most ? null : round(x * k)];
  }));
  // No calories beside plenty of protein, carbs and fat is a blank someone saved as 0.
  if (v.kcal === 0 && 4 * (v.protein ?? 0) + 4 * (v.carbs ?? 0) + 9 * (v.fat ?? 0) > 40) v.kcal = null;

  const fr = text(p.product_name_fr), name = text(p.product_name_en) || text(p.product_name) || fr;
  const brand = text(text(p.brands, 400).split(',')[0], 80);
  if (!name && (!brand || v.kcal === null)) return null;
  const liquid = [p.serving_quantity_unit, p.product_quantity_unit].some(u => /^ml$/i.test(u)) || /ml$/i.test(p.nutrition_data_per || '');
  const size = g => `${Math.round(g * 10) / 10} ${liquid ? 'mL' : 'g'}`;
  const units = [
    ...(serving ? [{ en: `1 serving (${size(serving)})`, fr: `1 portion (${size(serving).replace('.', ',')})`, g: serving }] : []),
    ...(pack && pack !== serving ? [{ en: `1 package (${size(pack)})`, fr: `1 emballage (${size(pack).replace('.', ',')})`, g: pack }] : [])
  ];
  return { name: name || brand, ...(fr && fr !== name ? { nameFr: fr } : {}), ...(name && brand ? { brand } : {}), v, units, ...(liquid ? { ml: 1 } : {}) };
}

/** `lookUp(codes)` resolves the product or null when the database has none, and rejects when it could not be asked. */
export function createProducts({ fetch: get = (...a) => fetch(...a), now = Date.now, userAgent = 'openGym/1.0 (food diary)' } = {}) {
  const known = new Map();
  let asked = [];
  async function one(code) {
    const hit = known.get(code);
    if (hit && now() - hit.at < (hit.product ? KEEP_MS : KEEP_MISS_MS)) return hit.product;
    asked = asked.filter(t => now() - t < 60000);
    if (asked.length >= PER_MINUTE) throw new Error('too many lookups');
    asked.push(now());
    const r = await get(`${HOST}${code}.json?fields=${FIELDS}`, { headers: { Accept: 'application/json', ...(userAgent && { 'User-Agent': userAgent }) }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (r.status !== 200 && r.status !== 404) throw new Error('HTTP ' + r.status);
    const body = await r.json();   // the database says "not found" in JSON too; a page that is not JSON is no answer
    if (r.status === 404 && body?.status !== 0) throw new Error('HTTP 404');
    const product = productFrom(body?.product);
    known.delete(code);
    if (known.size >= KEEP_MAX) known.delete(known.keys().next().value);
    known.set(code, { product, at: now() });
    return product;
  }
  return async codes => {
    for (const code of codes) { const product = await one(code); if (product) return product; }
    return null;
  };
}
