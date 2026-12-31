#!/usr/bin/env node
// Builds the food file the diary searches offline (src/lib/food/cnf.json) from Health Canada's
// Canadian Nutrient File. For a new edition, run it again and read the counts it prints:
//
//   node scripts/build-cnf.mjs [--from <folder with its earlier answers>] [--save <folder>]
//
// Contains information licensed under the Open Government Licence - Canada
// (https://open.canada.ca/en/open-government-licence-canada). Dataset:
// https://open.canada.ca/data/en/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const API = 'https://health-infobase.canada.ca/api/cnf/query'
const EDITION = '2026'
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'lib', 'food', 'cnf.json')
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null }
const from = arg('--from'), save = arg('--save')

// In the order of the diary's nutrients (src/lib/food/types.ts NUTRIENTS).
const NUTRIENTS = { kcal: 208, protein: 203, carbs: 205, fat: 204, fibre: 291, sugar: 269, satFat: 606, sodium: 307 }
const QUERIES = {
  // Both languages in one answer are too large for the service.
  fen: 'SELECT Food_Code, Food_Description_EN, Alternate_Description_EN, CNF_Food_Group_Code FROM food_name',
  ffr: 'SELECT Food_Code, Food_Description_FR, Alternate_Description_FR FROM food_name',
  mname: 'SELECT * FROM measure_name',
  mconv: 'SELECT Food_Code, Measure_Type_Code, Measure_Code, Measure_Weight_Conversion FROM measure_weight_conversion',
  ...Object.fromEntries(Object.values(NUTRIENTS).map(c => ['n' + c, `SELECT Food_Code, Nutrient_Amount FROM nutrient_amount WHERE Nutrient_Code='${c}'`])),
}

async function table(name) {
  if (from && existsSync(join(from, name + '.json'))) return JSON.parse(readFileSync(join(from, name + '.json'), 'utf8'))
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(API + '?' + new URLSearchParams({ q: QUERIES[name] }), { signal: AbortSignal.timeout(30000) })
      if (!r.ok) throw new Error('HTTP ' + r.status)
      const text = await r.text()
      const rows = JSON.parse(text)
      if (save) { mkdirSync(save, { recursive: true }); writeFileSync(join(save, name + '.json'), text) }
      return rows
    } catch (e) {
      if (i === 4) throw new Error(name + ': ' + e.message)
      await new Promise(done => setTimeout(done, 2000 * (i + 1)))
    }
  }
}

const clean = s => String(s || '').replace(/\s+/g, ' ').trim()
const round = (n, d) => Number(Number(n).toFixed(d))

/* A food's own measures, as someone would pick one: things you can count first, then a cup and a
   spoon. Plain weights are left out (grams are always there), and so are the other volumes: one
   plain volume is enough to offer millilitres. */
export function measuresOf(rows, names) {
  const units = []
  let ml = null
  for (const r of rows) {
    if (String(r.Measure_Type_Code) !== '6') continue
    const n = names.get(String(r.Measure_Code)), g = Number(r.Measure_Weight_Conversion)
    if (!n || !(g > 0)) continue
    const en = clean(n.en).replace(/,/g, '').replace(/\s*\([^)]*(?:dia|cm)\b[^)]*\)/gi, '')
    const fr = clean(n.fr || n.en).replace(/(\d+) ml,/g, '$1 ml').replace(/\s*\([^)]*(?:dia|cm)\b[^)]*\)/gi, '')
    if (/food guide/i.test(en) || /^[\d./ ]+\s*(?:g|kg|mg)$/i.test(en)) continue
    const vol = /^(\d+(?:\.\d+)?) ?ml(?: (.+))?$/i.exec(en)
    if (vol) {
      if (!vol[2] && (!ml || Number(vol[1]) === 100)) ml = round(g / Number(vol[1]), 4)
      if (!['250', '15', '5'].includes(vol[1])) continue
      units.push({ en, fr, g, rank: vol[1] === '250' ? 1 : 2 })
    } else units.push({ en, fr, g, rank: /^1 /.test(en) ? (/\b(medium|large egg|slice)\b/i.test(en) ? -1 : 0) : 3 })
  }
  const seen = new Set()
  const kept = units.sort((a, b) => a.rank - b.rank).filter(u => !seen.has(u.en) && seen.add(u.en)).slice(0, 7)
  return { ml, kept }
}

async function build() {
  const t = {}
  for (const name of Object.keys(QUERIES)) t[name] = await table(name)
  const fr = new Map(t.ffr.map(f => [f.Food_Code, f]))
  const names = new Map(t.mname.map(m => [String(m.Measure_Code), { en: m.Measure_Description_and_Unit_EN, fr: m.Measure_Description_and_Unit_FR }]))
  const byFood = Map.groupBy(t.mconv, m => m.Food_Code)
  const values = Object.values(NUTRIENTS).map(c => new Map(t['n' + c].map(x => [x.Food_Code, Number(x.Nutrient_Amount)])))
  const measures = [], index = new Map()
  const measureId = u => {
    const key = u.en + '\n' + u.fr
    if (!index.has(key)) { index.set(key, measures.length); measures.push([u.en, u.fr]) }
    return index.get(key)
  }
  const foods = t.fen.map(f => {
    const { ml, kept } = measuresOf(byFood.get(f.Food_Code) || [], names)
    const v = values.map((m, i) => (m.has(f.Food_Code) ? round(m.get(f.Food_Code), i === 0 || i === 7 ? 0 : 2) : null))
    const F = fr.get(f.Food_Code) || {}
    return [Number(f.Food_Code), clean(f.Food_Description_EN), clean(F.Food_Description_FR), clean(f.Alternate_Description_EN), clean(F.Alternate_Description_FR),
      Number(f.CNF_Food_Group_Code), v, ml, kept.map(u => [measureId(u), round(u.g, 1)])]
  }).sort((a, b) => a[0] - b[0])

  const bad = foods.filter(f => !f[1] || !f[2] || f[6].slice(0, 4).some(x => !(x >= 0)))
  if (foods.length < 5000 || bad.length) throw new Error(`refusing to write: ${foods.length} foods, ${bad.length} without a name or a main value`)
  writeFileSync(OUT, JSON.stringify({ edition: EDITION, measures, foods }) + '\n')
  const unknown = Object.keys(NUTRIENTS).map((k, i) => `${k} ${foods.filter(f => f[6][i] === null).length}`)
  console.log(`${foods.length} foods, ${measures.length} measures, ${foods.filter(f => f[8].length).length} foods with a measure of their own\nunknown: ${unknown.join(', ')}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await build()
