import { t } from '../../lib/i18n.js'
import { fmtNum } from '../../lib/format.js'
import { MUSCLE_NAME } from '../../lib/muscles.js'

// Beyond this many hours the number reads better in days.
const DAYS_FROM_H = 100

// Recovery Context, one row: how long since a muscle today's session works was last trained, from
// logged workouts (lib/today-session.js recoveryContext). Elapsed time, never a readiness score. With
// no history for those muscles there is nothing honest to show, so it says so.
//   recovery   { muscle, hours } | null
export default function RecoveryTile({ recovery }) {
  if (!recovery) return <div className="m1-tile m1-tile-recovery is-empty">
    <span className="m1-tile-title">{t('Recovery')}</span>
    <span className="m1-tile-note">{t('Fresh start')}</span>
  </div>
  return <div className="m1-tile m1-tile-recovery">
    <span className="m1-tile-title">{t(MUSCLE_NAME[recovery.muscle] || recovery.muscle)}</span>
    <span className="m1-metric">{recovery.hours >= DAYS_FROM_H
      ? t('{0} days since trained', fmtNum(Math.floor(recovery.hours / 24)))
      : t('{0} h since trained', fmtNum(recovery.hours))}</span>
  </div>
}
