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
import TodayRow from '../today/TodayRow.jsx'
import { addFoodSheet } from './FoodSheets.jsx'
import { RoundButton, undoToast } from '../entry-parts.jsx'
import { useFoodWords, valueName } from './parts.jsx'

const show = state => useStore.getState().update(s => { setCardState(s, 'home', 'food', state) })

// One row, like everything else on Today (components/today/today.css). A target is set on the Food page.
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

  if (!used && !target) return <div className="fd-intro">
    <button type="button" className="td-row" onClick={open}><span className="td-row-l">{t('Track what you eat')}</span><Icon name="chevronRight" className="chev" /></button>
    <RoundButton icon="xmark" label={t('Hide food from Today')} className="bare"
      onClick={() => { show('hidden'); undoToast(t('Hidden. Customize brings it back.'), () => show('shown')) }} />
  </div>

  const kcal = w.against('kcal', total.kcal, target?.kcal)
  const protein = valueName('protein') + ' ' + w.against('protein', total.protein, target?.protein)
  return <div className="fd-today">
    <TodayRow label={t('Food')} value={kcal} sub={protein} onClick={open} />
    <RoundButton icon="plus" label={t('Add food')} className="bare" onClick={() => addFoodSheet({ day: today, meal: mealAt(new Date()) })} />
  </div>
}
