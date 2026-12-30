// @vitest-environment happy-dom
// Favourites (issue #6): the Library floats starred exercises to the top of the current
// result list — after the search and body-part filters, without reordering the rest.
import React, { act } from 'react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Library from './Library.jsx'
import { useUI } from '../store/useUI.js'
import { EXDB } from '../lib/exercises.js'
import { fmtNum } from '../lib/format.js'
import { ownCasedNameLang, EXERCISE_NAME_LANGS, _setLangState } from '../lib/i18n-core.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: null }
  state.snapshot = () => ({ S: state.S, user: null, update: mut => { const next = structuredClone(state.S); mut(next); state.S = next } })
  return state
})
vi.mock('../store/useStore.js', () => {
  const useStore = selector => selector ? selector(mocks.snapshot()) : mocks.snapshot()
  useStore.getState = mocks.snapshot
  return { useStore }
})
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }))
vi.mock('../sheets.jsx', () => ({ exerciseDetailSheet: vi.fn(), addToRoutineSheet: vi.fn(), customExSheet: vi.fn() }))

const mounted = []
function render() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(<Library />))
  return host
}
const names = host => [...host.querySelectorAll('.item:not(.ex-new) .tt')].map(el => el.textContent)
const cssSource = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')

beforeEach(() => {
  mocks.S = { unit: 'kg', lang: 'en', routines: [], workouts: [], customEx: [], exWeights: {}, equipProfiles: [], activeEquipId: null, equipFilterOn: false }
  document.body.innerHTML = ''
})
afterEach(() => { act(() => { mounted.splice(0).forEach(root => root.unmount()) }) })

describe('Library favourites', () => {
  it('puts favourites first, marked with a star, and leaves the rest in catalogue order', () => {
    const plain = names(render())
    act(() => { mounted.splice(0).forEach(root => root.unmount()) })
    const fav = [plain[6], plain[2]]
    mocks.S.favEx = fav.map(n => EXDB.find(e => e.n === n).id)
    const host = render()
    const shown = names(host)
    expect(shown.slice(0, 2)).toEqual(plain.filter(n => fav.includes(n)))
    expect(shown.slice(2)).toEqual(plain.filter(n => !fav.includes(n)))
    const rows = [...host.querySelectorAll('.item:not(.ex-new)')]
    expect(rows[0].querySelector('.fav-star')).not.toBeNull()
    expect(rows[2].querySelector('.fav-star')).toBeNull()
  })

  // The Library is the one page whose header puts a text button beside the title, so it leaves the
  // title the least room of anywhere in the app — 95px for Polish, 125px for Russian on a 320px
  // screen. The button must stay reachable (it is flex:none, the title block shrinks), but a title
  // squeezed that far must not come apart: at 34px "Упражнения" broke into three lines, so the
  // title drops a step on phone widths and breaks a word only as a last resort.
  it('keeps the header button reachable without shredding the title', () => {
    expect(cssSource).toContain('.hdr>div{min-width:0}')
    expect(cssSource).toContain('.hdr>.btn{flex:none}')
    const h1 = cssSource.match(/^\.hdr h1\{([^}]*)\}/m)
    expect(h1?.[1]).toContain('font-size:30px')
    expect(h1?.[1]).toContain('overflow-wrap:break-word')
    expect(h1[1]).not.toContain('overflow-wrap:anywhere')
    expect(h1[1]).not.toContain('hyphens:auto')
  })

  it('keeps a favourite on top inside a body-part filter, but never pulls one in from elsewhere', () => {
    const chest = EXDB.filter(e => e.bp === 'chest')
    const legs = EXDB.find(e => e.bp !== 'chest')
    mocks.S.favEx = [chest[4].id, legs.id]
    const host = render()
    const chip = [...host.querySelectorAll('.chips .chip')].find(b => b.textContent === 'chest')
    act(() => chip.click())
    const shown = names(host)
    expect(shown[0]).toBe(chest[4].n)
    expect(shown).not.toContain(legs.n)
  })
})

// #290 took the title-casing off every translated name; the packs stored lower-case then read
// lower-case down the whole list. Only German's own casing is left alone.
describe('Library exercise-name casing per language', () => {
  const packs = import.meta.glob('../exercise-names/*.js', { eager: true, import: 'default' })
  afterEach(() => _setLangState('en', {}, null, null))

  for (const lang of EXERCISE_NAME_LANGS) {
    it(`${lang}: every translated row is ${ownCasedNameLang(lang) ? 'left in its own casing' : 'title-cased'}`, () => {
      const pack = packs[`../exercise-names/${lang}.js`]
      _setLangState(lang, {}, null, pack)
      // Starred so they render on the first page: a partial pack may not cover the first rows.
      mocks.S.favEx = Object.keys(pack).slice(0, 3)
      const rows = [...render().querySelectorAll('.item:not(.ex-new) .tt')]
      expect(rows.length).toBeGreaterThan(0)
      // ru and uk get a capital first letter in the text itself (#1247), so compare without case
      const translated = rows.filter(el => Object.values(pack).some(n => el.textContent.toLocaleLowerCase(lang).startsWith(n.toLocaleLowerCase(lang))))
      expect(translated.length, lang).toBeGreaterThan(0)
      for (const el of translated) expect(el.classList.contains('capitalize'), `${lang}: ${el.textContent}`).toBe(!ownCasedNameLang(lang))
    })
  }
})

// The header counts the catalogue, and from the first exercise of your own, those too (owner
// request for v1.3.10): "1324 animated exercises + 5 of your own". It has to stay one line on a
// phone where it can, and wraps beside the round buttons where it cannot.
describe('Library header count', () => {
  const COUNT = fmtNum(EXDB.length)
  const sub = host => host.querySelector('.hdr .sub').textContent
  const own = n => Array.from({ length: n }, (_, i) => ({ id: 'c' + i, n: 'my move ' + i, bp: 'chest', eq: '', custom: true }))
  afterEach(() => _setLangState('en', {}, null, null))

  it('shows only the catalogue while you have no exercises of your own', () => {
    expect(sub(render())).toBe(`${COUNT} with animations`)
  })

  it('adds "+ 1 of your own" for a single custom exercise', () => {
    mocks.S.customEx = own(1)
    expect(sub(render())).toBe(`${COUNT} animated exercises + 1 of your own`)
  })

  it('adds the count for several custom exercises', () => {
    mocks.S.customEx = own(5)
    expect(sub(render())).toBe(`${COUNT} animated exercises + 5 of your own`)
  })

  it('uses the language\'s own plural forms (Russian: 1 своё, 2 своих, 5 своих)', async () => {
    const { default: ru } = await import('../locales/ru.js')
    _setLangState('ru', ru, null, null)
    const forms = ru['{1} animated exercises + {0} of your own']
    expect(typeof forms).toBe('object')
    mocks.S.customEx = own(1)
    const one = sub(render())
    act(() => { mounted.splice(0).forEach(root => root.unmount()) })
    mocks.S.customEx = own(5)
    const five = sub(render())
    expect(one).toContain(fmtNum(EXDB.length))
    expect(five).toBe(forms.many.replace('{0}', '5').replace('{1}', fmtNum(EXDB.length)))
    expect(one).not.toBe(five.replace('5', '1'))
  })
})

// The filters live in one sheet behind the button beside the search: a type, and any number of
// equipments together (they were two single-choice chip rows on the page).
describe('Library filters', () => {
  const press = (host, text) => act(() => [...host.querySelectorAll('button')].find(b => b.textContent === text).click())
  const openFilters = host => {
    act(() => host.querySelector('.lib-filter').click())
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    mounted.push(root)
    act(() => root.render(useUI.getState().sheets.at(-1).render(() => {})))
    return el
  }
  const count = host => host.querySelector('.search-count')?.textContent

  it('applies two equipments together, shows how many filters are on, and clears them', () => {
    const host = render()
    let sheet = openFilters(host)
    press(sheet, 'barbell')
    press(sheet, 'dumbbell')
    expect(count(host)).toBeUndefined()   // nothing changes behind the sheet until the button
    press(sheet, 'Show exercises')
    expect(count(host)).toBe(fmtNum(EXDB.filter(e => ['barbell', 'dumbbell'].includes(e.eq)).length))
    expect(host.querySelector('.lib-filter-n').textContent).toBe('2')
    sheet = openFilters(host)
    press(sheet, 'Clear')
    press(sheet, 'Show exercises')
    expect(count(host)).toBeUndefined()
    expect(host.querySelector('.lib-filter-n')).toBeNull()
  })

  it('offers only the equipment the chosen type leaves', () => {
    const sheet = openFilters(render())
    press(sheet, 'cardio')
    const left = new Set(EXDB.filter(e => e.cat === 'cardio').map(e => e.eq))
    const shown = [...sheet.querySelectorAll('section:last-of-type .chip:not(.nocap)')].map(b => b.textContent)
    expect(shown.length).toBe(left.size)
    expect(shown.every(x => left.has(x))).toBe(true)
  })

  it('starts the open list with what you train, and has a chip for your favourites', () => {
    const squat = EXDB.find(e => e.n === 'barbell full squat')
    const press1 = EXDB.find(e => e.n === 'barbell bench press')
    mocks.S.routines = [{ id: 'r', name: 'Legs', ex: [{ id: squat.id, sets: 3 }] }]
    mocks.S.favEx = [press1.id]
    const host = render()
    expect(names(host).slice(0, 2)).toEqual([press1.n, squat.n])
    press(host, 'Favourites')
    expect(names(host)).toEqual([press1.n])
  })
})

describe('Library similar exercises', () => {
  const search = (host, text) => {
    const input = host.querySelector('.search input')
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    act(() => { setter.call(input, text); input.dispatchEvent(new Event('input', { bubbles: true })) })
  }
  const label = host => host.querySelector('.similar-label')?.textContent || null

  it('offers what comes close instead of "No match" when nothing matches exactly', () => {
    const host = render()
    search(host, 'dumbbell curl qwxz')
    expect(label(host)).toBe('No exact match. These come close:')
    expect(host.textContent).not.toContain('No match')
    expect(names(host).slice(0, 5).some(n => /dumbbell.*curl/.test(n))).toBe(true)
  })

  it('lists similar ones under a short result list, without repeating a result', () => {
    const host = render()
    search(host, 'face pull')
    expect(label(host)).toBe('Similar exercises')
    const all = names(host)
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('Library gym filter while searching', () => {
  const search = (host, text) => {
    const input = host.querySelector('.search input')
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    act(() => { setter.call(input, text); input.dispatchEvent(new Event('input', { bubbles: true })) })
  }
  const line = host => [...host.querySelectorAll('span')].find(el => el.textContent.startsWith('Not in "Home"'))
  const homeOnlyDumbbells = () => {
    mocks.S.equipProfiles = [{ id: 'home', name: 'Home', equipment: ['dumbbell'], accV: 1 }]
    mocks.S.activeEquipId = 'home'
    mocks.S.equipFilterOn = true
  }

  it('says how many matches the gym hid, and shows them all on a tap', () => {
    homeOnlyDumbbells()
    const host = render()
    search(host, 'bench press')
    const kept = names(host).length
    expect(line(host).textContent).toMatch(/^Not in "Home": \d+ more$/)
    expect(Number(line(host).textContent.match(/(\d+) more/)[1])).toBeGreaterThan(0)
    act(() => line(host).nextSibling.click())
    expect(line(host)).toBeUndefined()
    expect(names(host).length).toBeGreaterThan(kept)
  })
  it('says nothing while browsing, or when the gym hid none of the matches', () => {
    homeOnlyDumbbells()
    const host = render()
    expect(line(host)).toBeUndefined()
    search(host, 'dumbbell curl')
    expect(names(host).length).toBeGreaterThan(0)
    expect(line(host)).toBeUndefined()
  })
})

// Discord "Pick more than one equipment and type": the Filters sheet takes several, the strip
// shows one chip per pick to clear.
describe('Library filters, several picks', () => {
  it('filters by any of two equipment picks and clears them one at a time', async () => {
    const { useUI } = await import('../store/useUI.js')
    useUI.setState({ sheets: [] })
    const host = render()
    act(() => { host.querySelector('.lib-filter').click() })
    const sheet = useUI.getState().sheets.at(-1)
    const sh = document.createElement('div'); document.body.appendChild(sh)
    const root = createRoot(sh); mounted.push(root)
    act(() => root.render(sheet.render(() => {})))
    const chip = text => [...sh.querySelectorAll('.chip')].find(b => b.textContent.trim() === text)
    act(() => { chip('dumbbell').click() })
    act(() => { chip('cable').click() })
    expect(chip('dumbbell').getAttribute('aria-pressed')).toBe('true')
    expect(chip('cable').getAttribute('aria-pressed')).toBe('true')
    act(() => { [...sh.querySelectorAll('button')].at(-1).click() })   // Show exercises
    const clears = () => [...host.querySelectorAll('.chips .chip.on.ichip')].map(b => b.getAttribute('aria-label'))
    expect(clears()).toEqual(['Clear: dumbbell', 'Clear: cable'])
    const eqs = new Set([...host.querySelectorAll('.item:not(.lib-add) .ss')].map(x => x.textContent.split(', ').at(-1)).filter(x => !x.startsWith('With your own')))
    expect([...eqs].sort()).toEqual(['cable', 'dumbbell'])
    act(() => { host.querySelector('.chips .chip.on.ichip').click() })
    expect(clears()).toEqual(['Clear: cable'])
  })
})
