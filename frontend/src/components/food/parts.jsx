// The small pieces of the food diary's screens. They draw what they are given; the diary itself is
// lib/food.
import { useEffect, useId, useMemo, useState } from 'react'
import { loadCatalogue } from '../../lib/food/catalogue.ts'
import { amountText, nameIn, unitText } from '../../lib/food/diary.ts'
import { baseLang, dateLocale, getLang, t, useLang } from '../../lib/i18n.js'
import { useUI } from '../../store/useUI.js'
import Icon from '../Icon.jsx'
import './food.css'

export const mealName = id => ({ breakfast: t('Breakfast'), lunch: t('Lunch'), dinner: t('Dinner'), snacks: t('Snacks') })[id]
const VALUE_NAMES = () => ({ kcal: t('Calories'), protein: t('Protein'), carbs: t('Carbs'), fat: t('Fat'), fibre: t('Fibre'), sugar: t('Sugar'), satFat: t('Saturated fat'), sodium: t('Sodium') })
export const valueName = n => VALUE_NAMES()[n]

const plain = x => x.toLocaleString(dateLocale(), { maximumFractionDigits: 2 })
const whole = x => Math.round(x).toLocaleString(dateLocale())
/** Of one food: small values keep a decimal, so half a gram is not nothing. */
const fine = (n, x) => (n !== 'kcal' && n !== 'sodium' && x < 10 ? (Math.round(x * 10) / 10).toLocaleString(dateLocale()) : whole(x))
const UNIT = { kcal: 'kcal', sodium: 'mg' }

/** How the diary writes things, in the language the app is in. */
export function useFoodWords() {
  useLang()
  const lang = baseLang(getLang())
  return {
    name: f => nameIn(f, lang) || t('Quick entry'),
    /** "Pasta" for "Pasta (macaroni, spaghetti), enriched, cooked": enough to know what was just done. */
    short: f => nameIn(f, lang).replace(/\s*\([^)]*\)/g, '').split(',')[0].trim() || t('Quick entry'),
    amount: a => (a ? amountText(a, lang, plain) : ''),
    unit: u => unitText(u, lang),
    /** One value of one food; unknown is a dash, never 0. */
    value: (n, x) => (x === null || x === undefined ? '–' : `${fine(n, x)} ${UNIT[n] ?? 'g'}`),
    /** A total, which says so when something in it has no known value. */
    total: (n, { value, atLeast }) => { const s = `${whole(value)} ${UNIT[n] ?? 'g'}`; return atLeast ? t('at least {0}', s) : s },
    /** A total beside what was planned: "1,480 / 2,200 kcal". */
    against: (n, total, target) => {
      const unit = UNIT[n] ?? 'g'
      const s = `${whole(total.value)}${target ? ` / ${whole(target)}` : ''} ${unit}`
      return total.atLeast ? t('at least {0}', s) : s
    },
    whole,
    typed: x => (x === null || x === undefined ? '' : (Math.round(x * 100) / 100).toString().replace('.', lang === 'fr' ? ',' : '.')),
  }
}

/** The Canadian food file: loaded once, when something first needs it. */
export function useCatalogue() {
  const [state, set] = useState({ list: null, failed: false })
  const [tries, again] = useState(0)
  useEffect(() => {
    let here = true
    loadCatalogue().then(list => here && set({ list, failed: false }), () => here && set({ list: null, failed: true }))
    return () => { here = false }
  }, [tries])
  return useMemo(() => ({ ...state, retry: () => { set({ list: null, failed: false }); again(n => n + 1) } }), [state])
}

export function undoToast(msg, undo) {
  // The keyboard would hide it, and there is nothing left to type.
  document.activeElement?.blur?.()
  useUI.getState().toast(msg, { action: t('Undo'), onAction: undo })
}

export function Field({ label, value, onChange, suffix, inputMode = 'text', error, ...rest }) {
  const id = useId()
  return <div className="fd-field">
    <label htmlFor={id}>{label}</label>
    <div className="fd-input">
      <input id={id} value={value} onChange={e => onChange(e.target.value)} inputMode={inputMode} autoComplete="off"
        aria-invalid={error ? true : undefined} aria-describedby={error ? id + '-e' : undefined} {...rest} />
      {suffix && <span>{suffix}</span>}
    </div>
    {error && <p id={id + '-e'} className="fd-err">{error}</p>}
  </div>
}

/** A short set of choices, one picked. */
export function Pills({ label, options, value, onChange }) {
  return <div role="group" aria-label={label} className="fd-field">
    <p aria-hidden="true">{label}</p>
    <div className="fd-pills">
      {options.map(o => <button key={o.id} type="button" className={'fd-pill' + (o.id === value ? ' on' : '')} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.label}</button>)}
    </div>
  </div>
}

export const mealOptions = meals => meals.map(id => ({ id, label: mealName(id) }))

export const RoundButton = ({ icon, label, className = '', ...rest }) =>
  <button type="button" className={'fd-round ' + className} aria-label={label} {...rest}><Icon name={icon} /></button>

/** Foods listed with their amount and calories, and whatever stands before each. */
export function FoodLines({ items, children }) {
  const w = useFoodWords()
  return items.map(({ id, item, kcal }) => {
    const amount = w.amount(item.amount)
    return children(id, <>
      <span className="fd-line-n">{w.name(item)}{amount && <span>, {amount.replace(/ (?=g$|mL\b)/, '\u00a0')}</span>}</span>
      <span className="fd-num">{w.value('kcal', kcal).replace(/ kcal$/, '')}</span>
    </>)
  })
}
