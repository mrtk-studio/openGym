import Icon from '../Icon.jsx'
import { t } from '../../lib/i18n.js'
import { fmtDate, DAYN } from '../../lib/format.js'

// Rest Day: calm — an M1 surface, not Action Red, with the lime kept to one small mark. It answers
// "what should I know before my next workout?", so the next session is docked under it as one row:
// when, and what. Presentation only: the next session is nextTrainingDay's, resolved by Home.
//
//   done   a workout is already logged today (a freestyle session on a rest day)
//   next   { when, names } | null — null is a week with nothing in it
//   onPlan opens Plan, for a week with nothing in it
export default function TodayRestHero({ done, next, onPlan }) {
  const whenText = !next ? '' : next.when.key === 'tomorrow' ? t('Tomorrow')
    : next.when.key === 'weekday' ? t(DAYN[next.when.weekday]) : fmtDate(next.when.iso, true)
  const names = next?.names || []
  const joined = names.join(' + ')

  return <section className="m1-rest" aria-label={t('Rest day')}>
    <h2 className="m1-rest-title">{t('Rest day')}</h2>
    <p className="m1-rest-line">
      {done ? <><Icon name="checkCircle" />{t('Workout completed today.')}</>
        : <><i aria-hidden="true" />{next ? t('No workout scheduled today.') : t('Nothing scheduled yet.')}</>}
    </p>
    {next ? <div className="m1-next">
      <span className="m1-when">{whenText}</span>
      {names.length > 1 && joined.length > 22
        ? <ul className="m1-next-names">{names.map((n, i) => <li key={i}>{n}</li>)}</ul>
        : <div className="m1-next-name">{joined}</div>}
    </div> : <button className="m1-rest-plan" onClick={onPlan}><Icon name="calendar" /><span>{t('Set up in Plan')}</span></button>}
  </section>
}
