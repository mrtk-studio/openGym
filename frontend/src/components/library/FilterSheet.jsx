import { useState } from 'react'
import { t } from '../../lib/i18n.js'
import { byCategories, byEquipment, togglePick } from '../../lib/exercises.js'
import Icon from '../Icon.jsx'

// The Library's filters: any number of types and equipments, applied together with the button.
// Nothing here is a dead end: the equipment offered is what the chosen types leave.
//
//   list          the exercises the search and the body part leave
//   available(e)  whether the active equipment profile has it
export default function FilterSheet({ list, available, cat: startCat, eq: startEq, onApply, close }) {
  const [cat, setCat] = useState(startCat)
  const [eq, setEq] = useState(startEq)
  const { opts: cats, on: catOn, list: typed } = byCategories(list, cat)
  const { opts: eqs, on: eqOn } = byEquipment(typed.filter(available), eq)
  const chip = (label, on, onClick, plain) => <button key={label} type="button" className={'chip' + (plain ? ' nocap' : '') + (on ? ' on' : '')} aria-pressed={on} onClick={onClick}>{t(label)}</button>
  return <div className="m1v m1-filters">
    <div className="m1-sheet-top"><h3>{t('Filters')}</h3>
      <button type="button" className="iconbtn" onClick={close} aria-label={t('Close')}><Icon name="xmark" /></button></div>
    {cats.length > 1 && <section><h4>{t('Type')}</h4><div className="m1-wrap">
      {chip('Any type', !catOn.length, () => setCat([]), true)}
      {cats.map(x => chip(x, catOn.includes(x), () => setCat(togglePick(cat, x))))}
    </div></section>}
    {eqs.length > 1 && <section><h4>{t('Equipment')}</h4><div className="m1-wrap">
      {chip('Any equipment', !eqOn.length, () => setEq([]), true)}
      {eqs.map(x => chip(x, eqOn.includes(x), () => setEq(togglePick(eq, x))))}
    </div></section>}
    <div className="m1-filters-foot">
      <button type="button" className="m1-quiet" onClick={() => { setCat([]); setEq([]) }}>{t('Clear')}</button>
      <button type="button" className="m1-hero-cta" onClick={() => { onApply(catOn, eqOn); close() }}><Icon name="arrowRight" /><span>{t('Show exercises')}</span></button>
    </div>
  </div>
}
