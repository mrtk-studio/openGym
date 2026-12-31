// The food diary: one day of eating (docs/FORK_ARCHITECTURE.md, "Food diary"). Opened from Today.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import { addByScan, addFoodSheet, entrySheet, repeatSheet, saveAsMealSheet } from '../components/food/FoodSheets.jsx'
import { RoundButton } from '../components/entry-parts.jsx'
import { FoodLines, mealName, useFoodWords, valueName } from '../components/food/parts.jsx'
import CheckIn from '../components/food/CheckIn.jsx'
import { targetSheet } from '../components/food/TargetSheet.jsx'
import { dayOf, itemsOf, shiftDay } from '../lib/food/diary.ts'
import { food, useFood } from '../lib/food/live.ts'
import { targetOn } from '../lib/food/plan.ts'
import { MEALS } from '../lib/food/types.ts'
import { mealAt, scaled, sum } from '../lib/food/values.ts'
import { fmtDate, todayISO } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { useM1Canvas } from '../lib/use-m1-canvas.js'

export default function Food() {
  useM1Canvas()
  const nav = useNavigate()
  const w = useFoodWords()
  const { ready, docs, unsaved } = useFood()
  useEffect(() => { void food.flush() }, [])
  // null follows the clock, so a screen left open over midnight is still today's.
  const [picked, pick] = useState(null)
  const today = todayISO()
  const day = picked && picked < today ? picked : today
  const isToday = day === today
  const step = by => { const to = shiftDay(day, by); pick(to >= today ? null : to) }

  const entries = useMemo(() => dayOf(docs, day), [docs, day])
  const before = useMemo(() => dayOf(docs, shiftDay(day, -1)), [docs, day])
  const total = useMemo(() => sum(entries.map(x => x.entry)), [entries])
  const target = useMemo(() => targetOn(docs, day), [docs, day])
  const label = isToday ? t('Today') : day === shiftDay(today, -1) ? t('Yesterday') : fmtDate(day, true, day.slice(0, 4) !== today.slice(0, 4))
  const repeat = isToday ? t('Repeat yesterday') : t('Repeat the day before')
  const add = (meal, focus) => addFoodSheet({ day, meal: meal ?? mealAt(new Date()), focus })

  return <div className="narrow m1v fd-page">
    <div className="fd-hdr">
      <button className="iconbtn" data-back="/home" onClick={() => nav('/home')} aria-label={t('Today')}><Icon name="chevronLeft" /></button>
      <h1>{t('Food')}</h1>
      <div className="fd-day" role="group" aria-label={t('Day')}>
        <RoundButton icon="chevronLeft" className="bare" label={t('Previous day')} onClick={() => step(-1)} />
        <span aria-live="polite">{label}</span>
        <RoundButton icon="chevronRight" className="bare" label={t('Next day')} disabled={isToday} onClick={() => step(1)} />
      </div>
    </div>

    {ready && <>
      {unsaved && <p className="fd-note" role="alert">{t('This device could not store your last change. Keep the app open until it has been sent.')}</p>}
      <section className="m1-tile" aria-label={t('Totals')}>
        <div className="fd-now">
          <p className="fd-big fd-num">{w.against('kcal', total.kcal, target?.kcal)}</p>
          {target && <p className="fd-num">{leftText(target.kcal - total.kcal.value, total.kcal.atLeast, w)}</p>}
        </div>
        <dl className="fd-macros">
          {['protein', 'carbs', 'fat'].map(n => <div key={n}><dt>{valueName(n)}</dt><dd className="fd-num">{w.against(n, total[n], target?.[n]).replace(/ (?=g$)/, '\u00a0')}</dd></div>)}
        </dl>
        {isToday && <button type="button" className="fd-save" onClick={targetSheet}>{target ? t('Change target') : t('Set a target')}</button>}
      </section>
      {isToday && <CheckIn docs={docs} today={today} />}
      {!entries.length && before.length > 0 &&
        <button type="button" className="fd-repeat" onClick={() => repeatSheet({ entries: before, title: repeat, day })}><Icon name="repeat" />{repeat}</button>}
      {MEALS.map(id => <Meal key={id} id={id} entries={entries.filter(x => x.entry.meal === id)} onAdd={() => add(id)} />)}
      <div className="fd-bar"><div>
        <button type="button" className="fd-main" onClick={() => add(null, true)}><Icon name="magnifier" />{t('Search')}</button>
        <button type="button" className="fd-alt" onClick={() => addByScan({ day, meal: mealAt(new Date()) })}><Icon name="barcode" />{t('Scan')}</button>
        <button type="button" className="fd-alt" onClick={() => add(null)}><Icon name="history" />{t('Eat again')}</button>
      </div></div>
    </>}
  </div>
}

/** What is left of the day's target. Over is only a number; with an unknown value it is a limit. */
function leftText(left, open, w) {
  const n = w.whole(Math.abs(left))
  if (Math.round(left) < 0) return open ? t('at least {0} over', n) : t('{0} over', n)
  return open ? t('at most {0} left', n) : t('{0} left', n)
}

function Meal({ id, entries, onAdd }) {
  const w = useFoodWords()
  const name = mealName(id)
  const kcal = sum(entries.map(x => x.entry)).kcal
  return <section className="m1-tile fd-meal" aria-label={name}>
    <div className="fd-meal-h">
      <h2>{name}</h2>
      <span className="fd-num">{entries.length ? w.total('kcal', kcal) : <span aria-label={t('Nothing logged')}>–</span>}</span>
      <RoundButton icon="plus" label={t('Add to {0}', name)} onClick={onAdd} />
    </div>
    {entries.length > 0 && <ul>
      <FoodLines items={entries.map(x => ({ id: x.id, item: x.entry, kcal: scaled(x.entry).kcal, logged: x }))}>
        {(entryId, line) => <li key={entryId}><button type="button" className="fd-line" onClick={() => entrySheet(entries.find(x => x.id === entryId))}>{line}</button></li>}
      </FoodLines>
    </ul>}
    {entries.length > 1 && <button type="button" className="fd-save" onClick={() => saveAsMealSheet(itemsOf(entries), name)}>{t('Save as meal')}</button>}
  </section>
}
