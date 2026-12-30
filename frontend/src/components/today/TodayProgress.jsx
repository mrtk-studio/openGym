import { t, exerciseNameFor, exerciseNameClass } from '../../lib/i18n.js'
import { exOr } from '../../lib/exercises.js'
import { fmtNum, fmtVol, fmtDate } from '../../lib/format.js'

// Today's Progress section: the best weight of one exercise over its last sessions, then the streak
// and the week's volume side by side. All of it is logged history (lib/today-progress.js); nothing
// here predicts. Presentation only; the card opens that exercise's history, the streak the calendar.
//
//   progress  exerciseProgress() or null       chart   draw the bars (a rest day shows the number alone)
//   streak    { weeks, total }                  volume  this week's, in the profile's unit
export default function TodayProgress({ progress, chart, streak, volume, unit, onExercise, onStreak }) {
  const ex = progress && exOr(progress.id)
  const pts = progress?.points || []
  const lo = Math.min(...pts.map(p => p.w)), hi = Math.max(...pts.map(p => p.w))
  const last = pts.at(-1)
  // Loads sit close together, so the bars show the spread between them, not their share of the load.
  const height = w => (hi > lo ? 45 + ((w - lo) / (hi - lo)) * 55 : 100)
  return <section className="m1-progress">
    <h2 className="m1-sec">{t('Progress')}</h2>
    {progress && <button type="button" className="m1-tile m1-pg" onClick={() => onExercise(progress.id)}>
      <span className="m1-pg-top">
        <span className={exerciseNameClass(ex)}>{exerciseNameFor(ex)}</span>
        {progress.change !== 0 && <span className={'m1-pg-change' + (progress.better ? ' up' : '')}><bdi dir="ltr">{(progress.change > 0 ? '+' : '−') + fmtNum(Math.abs(progress.change))} {unit}</bdi></span>}
      </span>
      <span className="m1-pg-now"><bdi>{fmtNum(last.w)} <small>{unit}{last.r ? ' × ' + last.r : ''}</small></bdi></span>
      {chart && <span className="m1-pg-bars" aria-hidden="true">
        {pts.map((p, i) => <span key={i} title={fmtDate(p.d, true)}><em>{fmtNum(p.w)}</em><i style={{ height: height(p.w) + '%' }} /></span>)}
      </span>}
    </button>}
    <div className="m1-tiles">
      <button type="button" className="m1-tile m1-stat m1-streak" onClick={onStreak}>
        <span className="m1-kicker">{t('Week streak')}</span>
        <span className="m1-stat-v">{fmtNum(streak.weeks)}</span>
        <span className="m1-tile-note">{streak.total}</span>
      </button>
      <div className="m1-tile m1-stat">
        <span className="m1-kicker">{t('Volume')}</span>
        <span className="m1-stat-v">{fmtVol(Math.round(volume), unit)}</span>
        <span className="m1-tile-note">{t('This week')}</span>
      </div>
    </div>
  </section>
}
