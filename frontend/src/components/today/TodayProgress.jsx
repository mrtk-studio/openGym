import { t, exerciseNameFor, exerciseNameClass } from '../../lib/i18n.js'
import { exOr } from '../../lib/exercises.js'
import { fmtNum, fmtVol } from '../../lib/format.js'
import ProgressBars from '../progress/ProgressBars.jsx'

// Today's Progress section: the best weight of one exercise over its last sessions, then the streak
// and the week's volume side by side. All of it is logged history (lib/today-progress.js); nothing
// here predicts. Presentation only; the card opens that exercise's history, the streak the calendar.
//
//   progress  exerciseProgress() or null       chart   draw the bars (a rest day shows the number alone)
//   streak    { weeks, total, meta }, or null with Motivation off      volume  this week's, in the profile's unit
//   children  what else the section has to say: the week's little party, the weekly sets line
export default function TodayProgress({ progress, chart, streak, volume, unit, onExercise, onStreak, children }) {
  const ex = progress && exOr(progress.id)
  const pts = progress?.points || []
  const last = pts.at(-1)
  return <section className="m1-progress">
    <h2 className="m1-sec">{t('Progress')}</h2>
    {progress && <button type="button" className="m1-tile m1-pg" onClick={() => onExercise(progress.id)}>
      <span className="m1-pg-top">
        <span className={exerciseNameClass(ex)}>{exerciseNameFor(ex)}</span>
        {progress.change !== 0 && <span className={'m1-pg-change' + (progress.better ? ' up' : '')}><bdi dir="ltr">{(progress.change > 0 ? '+' : '−') + fmtNum(Math.abs(progress.change))} {unit}</bdi></span>}
      </span>
      <span className="m1-pg-now"><bdi>{fmtNum(last.w)} <small>{unit}{last.r ? ' × ' + last.r : ''}</small></bdi></span>
      {chart && <ProgressBars points={pts.map(p => ({ d: p.d, y: p.w }))} />}
    </button>}
    <div className="m1-tiles">
      {streak && <button type="button" className="m1-tile m1-stat m1-streak" onClick={onStreak}>
        <span className="m1-kicker">{t('Week streak')}</span>
        <span className="m1-stat-v">{fmtNum(streak.weeks)}</span>
        <span className="m1-tile-note">{streak.total}</span>
        {streak.meta && <span className="m1-tile-note m1-streak-meta">{streak.meta}</span>}
      </button>}
      <div className="m1-tile m1-stat">
        <span className="m1-kicker">{t('Volume')}</span>
        <span className="m1-stat-v">{fmtVol(Math.round(volume), unit)}</span>
        <span className="m1-tile-note">{t('This week')}</span>
      </div>
    </div>
    {children}
  </section>
}
