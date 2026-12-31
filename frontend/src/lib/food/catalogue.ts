// The Canadian Nutrient File on the device (cnf.json, built by scripts/build-cnf.mjs) and
// the search over it. The file is a chunk of its own, loaded the first time food is searched.
import { NUTRIENTS } from './types.ts'
import type { Food, Unit, Values } from './types.ts'

type Row = [code: number, en: string, fr: string, altEn: string, altFr: string, group: number, v: (number | null)[], ml: number | null, units: [number, number][]]
export interface CnfFile { edition: string; measures: [string, string][]; foods: Row[] }

export const fold = (s: string) => s.replace(/œ/gi, 'oe').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
// "eggs" finds "egg" and "pommes" "pomme"; a word's own double s stays ("grass", "couscous").
const stem = (w: string) => (w.length > 3 && /[sx]$/.test(w) && !/(ss|us)$/.test(w) ? w.slice(0, -1) : w)
export const words = (s: string) => fold(s).split(/[^a-z0-9%]+/).filter(Boolean).map(stem)

/** One language's name of a food, ready to compare with what was typed. */
interface Indexed { parts: string[][]; all: string[]; alt: string[] }
export interface Searchable { food: Food; names: Indexed[]; rank: number }

const index = (name: string, alt = ''): Indexed => {
  const parts = name.replace(/\([^)]*\)/g, ' ').split(',').map(words).filter(p => p.length)
  return { parts, all: words(name), alt: words(alt) }
}

// What people mean less often when they type a plain word. Words are stems, in both languages.
const RARE = new Set(('dehydrated deshydrate dried seche powder poudre baby bebe infant nourrisson condensed condense unprepared mix melange ' +
  'imitation substitute succedane frozen congele surgele canned conserve sodium low faible reduced reduit light leger fat free gra ' +
  'dessert soup soupe sauce cereal cereale candie bonbon pie tarte cake gateau juice ju drink boisson flavour flavoured saveur ' +
  'skin peau pelure only seulement uncooked non goat chevre brebi sheep flour farine oil huile seed graine leave feuille').split(' '))
// Freshly cooked or raw is what a kitchen has.
const PLAIN = new Set('raw cru crue cooked cuit cuite roasted roti rotie boiled bouilli bouillie grilled grille whole entier entiere plain nature fresh frai'.split(' '))
// Baby food, fast food and mixed dishes answer to their own names, not to an ingredient's.
const GROUP: Record<number, number> = { 3: -30, 21: -4, 22: -4, 6: -3, 17: -3 }

export const searchable = (food: Food, { alt = '', altFr = '', also = [], rank = 0 }: { alt?: string; altFr?: string; also?: string[]; rank?: number } = {}): Searchable =>
  ({ food, rank, names: [index([food.name, food.brand].filter(Boolean).join(', '), alt), ...(food.nameFr ? [index(food.nameFr, altFr)] : []), ...also.map(a => index(a))] })

function scoreName(q: string[], n: Indexed): number {
  let score = 0
  const used = new Set<string>()
  for (const w of q) {
    const last = w === q[q.length - 1]
    let best = 0
    n.all.forEach((x, i) => {
      const s = x === w ? 20 - Math.min(i, 8) : x.startsWith(w) && (last || w.length > 3) ? 10 - Math.min(i, 8) : 0
      if (s > best) { best = s; used.add(x) }
    })
    if (!best && n.alt.some(x => x === w || (last && x.startsWith(w)))) best = 7
    if (!best && w.length > 3 && n.all.some(x => x.includes(w))) best = 1
    if (!best) return -Infinity
    score += best
  }
  // "Cheese, cheddar": what was typed is a whole part of the name, and the sooner the better.
  const exact = n.parts.findIndex(p => p.length === q.length && p.every(x => q.includes(x)))
  if (exact >= 0) score += 14 - Math.min(exact, 4) * 3
  else if (n.parts[0] && q.every(w => n.parts[0]!.includes(w))) score += 6
  for (const x of new Set(n.all)) if (!q.includes(x)) score += RARE.has(x) ? -5 : PLAIN.has(x) ? 1 : -0.9
  return score
}

/** The best matches first. Every word typed has to be somewhere in the food's name. */
export function search(query: string, list: Searchable[], limit = 30): Food[] {
  const q = words(query)
  if (!q.length) return []
  const hits: { food: Food; score: number }[] = []
  for (const s of list) {
    const score = Math.max(...s.names.map(n => scoreName(q, n))) + s.rank
    if (score > -100) hits.push({ food: s.food, score })
  }
  return hits.sort((a, b) => b.score - a.score || a.food.name.length - b.food.name.length).slice(0, limit).map(h => h.food)
}

// What a kitchen usually has. A plain word finds these before the duck eggs and the chicken feet;
// where two match alike, the one named first here wins. Codes of the Canadian Nutrient File.
const STAPLES = [
  125, 130, 129, 133, 132, 126, 842, 841, 854, 853, 614, 919, 918, 6872, 816, 815, 4997, 4996, 2687, 2683, 6112, 6146, 1932, 1780, 5407, 7219, 1148, 1172,
  3183, 3182, 3053, 3131, 3084, 5967, 3199, 3212, 3211, 61, 63, 113, 114, 7469, 6979, 6961, 118, 92, 119, 111, 35, 107, 120, 108, 40, 47, 28,
  4523, 4497, 4464, 5917, 4067, 4066, 3702, 3708, 3671, 4049, 1464, 1465, 1475, 1242, 2419, 2417, 2439, 2242, 2240, 2380, 2375, 2374, 2460, 2363, 2116, 2398, 2401, 2484, 2413, 2213,
  2399, 2386, 2385, 1991, 2410, 2388, 1511, 1704, 1696, 1722, 1731, 1728, 1749, 1705, 1747, 1603, 1734, 1691, 1585, 5956,
  2534, 2577, 3414, 6289, 2511, 3393, 3390, 7061, 3377, 4870, 4911, 422, 451, 4294, 4318, 4326, 4295, 531, 2494,
  2873, 4779, 2909, 1620, 1752, 5288, 2943, 2850, 6772, 6883, 4407, 3811, 3882, 3935,
]
const STAPLE = new Map(STAPLES.map((code, i) => [code, 15 - i / 50]))

// What people here call it, where the file does not.
const ALSO: Record<number, string[]> = {
  2419: ['patate'], 2417: ['patate'], 2439: ['patates frites', 'fries', 'frites'], 1464: ['oatmeal', 'gruau'], 1465: ['oatmeal', 'gruau', 'porridge'],
  6112: ['steak', 'bifteck'], 6146: ['steak', 'bifteck'], 2494: ['ketchup'], 5288: ['coke', 'pepsi', 'cola'], 4407: ['croustilles', 'chips'],
  3390: ['garbanzo'], 4464: ['spaghetti', 'macaroni'],
}

const DRINKS = 14
/** Nobody means a whole pie, loaf or roast: past this many grams a measure is no first guess. */
const ONE_MAX = 400

export function foodsOf(file: CnfFile): Searchable[] {
  return file.foods.map(([code, en, fr, altEn, altFr, group, v, ml, measured]) => {
    const units: Unit[] = measured.map(([i, g]) => ({ en: file.measures[i]![0], fr: file.measures[i]![1], g }))
    const one = units.find(u => u.en.startsWith('1 ') && u.g <= ONE_MAX)
    const cup = units.find(u => u.en === '250 ml')
    const pour = group === DRINKS || /\bmilk, fluid|^milk\b/i.test(en)
    const food: Food = {
      src: 'cnf', ref: 'cnf:' + code, name: en, nameFr: fr, units, ...(ml ? { ml } : {}),
      v: Object.fromEntries(NUTRIENTS.map((n, i) => [n, v[i] ?? null])) as Values,
      start: pour && cup ? { q: 1, unit: cup } : one ? { q: 1, unit: one } : { q: 100 },
    }
    return searchable(food, { alt: altEn, altFr, also: ALSO[code], rank: STAPLE.get(code) ?? GROUP[group] ?? 0 })
  })
}

let loading: Promise<Searchable[]> | null = null
/** The whole file, once. A load that failed is tried again the next time it is asked for. */
export function loadCatalogue(): Promise<Searchable[]> {
  loading ??= import('./cnf.json').then(m => foodsOf(m.default as unknown as CnfFile))
    .catch(e => { loading = null; throw e })
  return loading
}
