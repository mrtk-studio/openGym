// Food on Today: what was eaten so far and the way in. Nothing at all while the module is off.
import { useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { dayOf, hasEntries } from '../../lib/food/diary.ts'
import { food, useFood } from '../../lib/food/live.ts'
import { targetOn } from '../../lib/food/plan.ts'
import { mealAt, sum } from '../../lib/food/values.ts'
import { todayISO } from '../../lib/format.js'
import { t } from '../../lib/i18n.js'
import { setCardState } from '../../lib/page-layout.js'
import { useStore } from '../../store/useStore.js'
import Icon from '../Icon.jsx'
import { addFoodSheet } from './FoodSheets.jsx'
import { targetSheet } from './TargetSheet.jsx'
import { RoundButton, undoToast, useFoodWords, valueName } from './parts.jsx'

const show = state => useStore.getState().update(s => { setCardState(s, 'home', 'food', state) })

export default function FoodCard() {
  const nav = useNavigate()
  const w = useFoodWords()
  const { ready, docs } = useFood()
  const today = todayISO()
  useEffect(() => { void food.flush() }, [])
  const used = useMemo(() => hasEntries(docs), [docs])
  const total = useMemo(() => sum(dayOf(docs, today).map(x => x.entry)), [docs, today])
  const target = useMemo(() => targetOn(docs, today), [docs, today])
  if (!ready) return null
  const open = () => nav('/food')

  if (!used && !target) return <div className="m1-group"><div className="fd-intro">
    <button type="button" className="m1-row" onClick={open}><span className="m1-row-t">{t('Track what you eat')}</span><Icon name="chevronRight" className="chev" /></button>
    <RoundButton icon="xmark" label={t('Hide food from Today')} className="bare"
      onClick={() => { show('hidden'); undoToast(t('Hidden. Customize brings it back.'), () => show('shown')) }} />
  </div></div>

  const kcal = w.against('kcal', total.kcal, target?.kcal)
  const protein = valueName('protein') + ' ' + w.against('protein', total.protein, target?.protein)
  return <section className="m1-tile fd-today">
    <button type="button" className="fd-open" onClick={open} aria-label={[t('Food'), kcal, protein].join(', ')}>
      <span className="fd-today-h"><h2>{t('Food')}</h2><Icon name="chevronRight" className="chev" /></span>
      <span className="fd-big fd-num">{kcal}</span>
      <span className="fd-sub fd-num">{protein}</span>
    </button>
    <div className="fd-pills">
      <button type="button" className="fd-pill" onClick={() => addFoodSheet({ day: today, meal: mealAt(new Date()) })}><Icon name="plus" />{t('Add food')}</button>
      {!target && <button type="button" className="fd-pill" onClick={targetSheet}>{t('Set a target')}</button>}
    </div>
  </section>
}
