// The food diary's documents as a server stores them (docs/FORK_ARCHITECTURE.md, "Food diary"):
// one per month of entries and `main` for the rest, each a map of items with the time of their last
// edit. Devices join two copies themselves (frontend/src/lib/food/doc.ts), so a server only checks
// the shape, refuses a write over a copy its sender has not read, and never looks into an item.
// Shared by server.js and the hosted web app (frontend/cloud/app.js).

export const FOOD_ID = /^(?:main|20\d\d-(?:0[1-9]|1[0-2]))$/;
const ITEM_ID = /^[a-z0-9][\w:.-]{0,79}$/i;
/** A month of ten entries a day is about 150 KB. */
export const MAX_FOOD_BYTES = 2 * 1024 * 1024;
const isMap = x => !!x && typeof x === 'object' && !Array.isArray(x);

export const foodIds = text => [...new Set(String(text || '').split(',').filter(id => FOOD_ID.test(id)))];

/** Why this is no food document, or null. */
export function badFood(doc) {
  if (!isMap(doc) || !isMap(doc.items)) return 'invalid food';
  for (const [id, x] of Object.entries(doc.items)) if (!ITEM_ID.test(id) || !isMap(x) || !Number.isFinite(x.t)) return 'invalid food';
  return Buffer.byteLength(JSON.stringify(doc)) > MAX_FOOD_BYTES ? 'too large' : null;
}

/** Without everything last edited up to a "Reset everything"; null when that changes nothing. */
export function pruneFood(doc, resetAt) {
  const all = Object.entries(doc.items), kept = all.filter(([, x]) => x.t > resetAt);
  return kept.length === all.length ? null : { items: Object.fromEntries(kept) };
}

/** The clock as well as the last number, so a document that starts over never repeats one. */
export const nextFoodRev = (rev, now = Date.now()) => Math.max(rev + 1, now);
