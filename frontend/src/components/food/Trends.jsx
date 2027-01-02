// Food on Progress: weeks of eating beside weight and lifts. It draws what lib/food/trends.ts counts.
import { useEffect, useMemo, useState } from 'react'
import { hasEntries } from '../../lib/food/diary.ts'
import { food, useFood } from '../../lib/food/live.ts'
import { foodTrends } from '../../lib/food/trends.ts'
import { fmtDate, fmtNum, todayISO } from '../../lib/format.js'
import { t } from '../../lib/i18n.js'
import { isOn } from '../../lib/modules.js'
import { Segmented } from '../ui.jsx'
import { useFoodWords, valueName } from './parts.jsx'

const rangeOptions = () => [{ value: 1, label: t('1W') }, { value: 4, label: t('4W') }, { value: 12, label: t('12W') }]
const W = 340, H = 110

/** One bar a day with a tick at that day's target. A day not logged stays empty. */
function Bars({ days, label }) {
  const top = Math.max(1, ...days.map(x => Math.max(x.kcal ?? 0, x.target ?? 0))) * 1.05
  const step = W / days.length, y = kcal => H - kcal / top * H
  return <>
    <svg className="ft-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
      {days.map((x, i) => <g key={x.d} data-slot>
        {x.kcal !== null && <rect data-bar x={i * step + step * .15} width={step * .7} y={y(x.kcal)} height={H - y(x.kcal)} />}
        {x.target !== null && <line x1={i * step} x2={(i + 1) * step} y1={y(x.target)} y2={y(x.target)} vectorEffect="non-scaling-stroke" />}
      </g>)}
    </svg>
    <div className="ft-dates" aria-hidden="true"><span>{fmtDate(days[0].d, true)}</span><span>{fmtDate(days.at(-1).d, true)}</span></div>
  </>
}

const Row = ({ label, children }) => <div><dt>{label}</dt><dd>{children}</dd></div>

function weightText(perWeek, unit) {
  if (perWeek === null) return t('Not enough weigh-ins')
  const n = Math.round(Math.abs(perWeek) * 10) / 10
  const by = `${fmtNum(n)}\u00a0${unit}`
  return !n ? t('Steady') : perWeek < 0 ? t('Down {0} a week', by) : t('Up {0} a week', by)
}

export default function FoodTrends({ S }) {
  const w = useFoodWords()
  const { ready, docs } = useFood()
  useEffect(() => { void food.flush() }, [])
  const [weeks, setWeeks] = useState(4)
  const today = todayISO()
  const shown = ready && isOn(S, 'food') && hasEntries(docs)
  const r = useMemo(() => (shown ? foodTrends(docs, S, today, weeks) : null), [shown, docs, S, today, weeks])
  if (!r) return null

  const hits = ({ hit, of }, unsure) => (of ? t('{0} of {1} logged days', hit, of) : unsure ?? t('No target for these days'))
  const { average } = r
  return <>
    <h2 className="m1-sec">{t('Food')}</h2>
    <div className="card ft">
      <Segmented className="seg-range" of={t('Food')} value={weeks} onChange={setWeeks} options={rangeOptions()} />
      {r.logged ? <>
        <dl className="ft-rows fd-num">
          <Row label={t('Protein target hit')}>{hits(r.protein, r.proteinAimed ? t('Protein not known for these days') : null)}</Row>
          <Row label={t('Within calories')}>{hits(r.calories)}</Row>
          <Row label={t('Average a day')}>
            {w.value('kcal', average.kcal)}
            <span>{['protein', 'carbs', 'fat'].map(n => `${valueName(n)} ${w.value(n, average[n])}`).join(' · ')}</span>
          </Row>
        </dl>
        <Bars days={r.days} label={t('Calories per day: {0} logged days', r.logged)} />
      </> : <p className="fd-note">{t('No full days logged in this time')}</p>}
      <dl className="ft-rows fd-num">
        {isOn(S, 'body') && <Row label={t('Weight, last {0} weeks', Math.round(r.weightDays / 7))}>{weightText(r.weight, S.unit)}</Row>}
        <Row label={t('Lifts, last {0} weeks', r.liftDays / 7)}>{r.lifts ? t('{0} up, {1} steady, {2} down', r.lifts.up, r.lifts.steady, r.lifts.down) : t('Not enough sessions')}</Row>
      </dl>
    </div>
  </>
}
