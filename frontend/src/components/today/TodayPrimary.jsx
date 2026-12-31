import Elapsed from '../Elapsed.jsx'
import { t } from '../../lib/i18n.js'
import { exCount, fmtDate, DAYN } from '../../lib/format.js'
import { listOf } from './focus.js'
import ExerciseRows from './ExerciseRows.jsx'
import TodayNewUser from './TodayNewUser.jsx'
import TodayRow from './TodayRow.jsx'
import TodayTitle from './TodayTitle.jsx'

const upper = s => s.charAt(0).toUpperCase() + s.slice(1)
const minutes = n => (n ? t('{0} min', String(n)) : null)

/** Where the running session stands: "Exercise 2 of 6, set 3 of 4". */
function whereText(current, total) {
  if (!current) return null
  const at = t('Exercise {0} of {1}', current.index + 1, total), { set } = current
  if (set && !set.warmup) return t('Exercise {0} of {1}, set {2} of {3}', current.index + 1, total, set.no, set.of)
  return set ? at + ' · ' + t('Warm-up') : current.allDone ? at + ' · ' + t('All sets done') : at
}

function NextRow({ next }) {
  if (!next) return null
  const { when, names } = next
  return <div className="td-next"><TodayRow label={t('Next workout')} value={names.join(' + ')}
    sub={when.key === 'tomorrow' ? t('Tomorrow') : when.key === 'weekday' ? t(DAYN[when.weekday]) : fmtDate(when.iso, true)} /></div>
}

// The top of Today: what today is, the week, and the workout itself, as one list. Presentation only:
// Home decides the state (lib/today-state.js) and hands over what to say; taps go back as callbacks.
//
//   state      { kind, mode, done } from classifyToday      week   the week (WeekTile), in every state but New User
//   name       the open session's own name (never today's schedule: another workout may be running)
//   planned    { names, count, focus, minutes, exercises }  rescheduled   it comes from a day override
//   active     { start, progress, current, exercises }      an open session (lib/today-active.js)
//   finished   [{ id, name, minutes, sets, onOpen }]        what was done today, once the plan is covered
//   next       { when, names } | null                       the next session, on a rest or finished day
//   sessions   [{ key, name, done, onOpen }]                a day trained in separate sessions
export default function TodayPrimary({ state, name, planned, rescheduled, active, finished, next, sessions, week, onBuild, onFreestyle, onPlan, onOpenExercise }) {
  const { kind, mode } = state
  const slot = body => <div className="today-primary" data-tour="today" data-state={kind} data-mode={mode || undefined}>{body}</div>

  if (kind === 'new-user') return slot(<TodayNewUser onBuild={onBuild} onFreestyle={onFreestyle} />)

  if (kind === 'active' && mode !== 'live') return slot(<>
    <TodayTitle names={[name]} detail={mode === 'editing' ? t('Editing a saved workout') : t('Log a past workout')} />
    {week}
  </>)

  if (kind === 'active') {
    const where = whereText(active.current, active.progress.total)
    return slot(<section aria-label={t('Workout in progress')}>
      <TodayTitle names={[name]} detail={(where || active.start > 0) && <>
        {where && <span className="td-where">{where}</span>}{where && active.start > 0 && ' · '}
        {active.start > 0 && <span className="td-clock"><Elapsed start={active.start} /></span>}
      </>} />
      {week}
      <ExerciseRows exercises={active.exercises} current={active.current?.index} onOpen={onOpenExercise} />
    </section>)
  }

  if (finished) {
    const [only] = finished
    return slot(<>
      <TodayTitle names={finished.map(w => w.name)} done />
      {week}
      {finished.length === 1 ? <>
        {only.minutes && <TodayRow label={t('Time')} value={minutes(only.minutes)} />}
        <div className="td-done"><TodayRow label={t('Sets')} value={String(only.sets)} onClick={only.onOpen} /></div>
      </> : finished.map(w => <div key={w.id} className="td-done"><TodayRow label={w.name} value={[minutes(w.minutes), t('{0} sets', String(w.sets))].filter(Boolean).join(', ')} onClick={w.onOpen} /></div>)}
      <NextRow next={next} />
    </>)
  }

  if (kind === 'planned') return slot(<section aria-label={t("Today's training")}>
    <TodayTitle names={planned.names} detail={[
      planned.focus?.length ? upper(listOf(planned.focus)) : exCount(planned.count),
      planned.minutes > 0 && t('About {0} min', planned.minutes),
      rescheduled && t('Rescheduled'),
    ].filter(Boolean).join(' · ')} />
    {week}
    {sessions?.map(s => <div key={s.key} className="td-session"><TodayRow label={s.name} value={s.done ? t('Done') : t('Start')} onClick={s.onOpen} /></div>)}
    <ExerciseRows key={planned.names.join()} exercises={planned.exercises} onOpen={onOpenExercise} />
  </section>)

  return slot(<section aria-label={t('Rest day')}>
    <TodayTitle names={[t('Rest day')]} detail={!next && t('Nothing scheduled yet.')} />
    {week}
    {next ? <NextRow next={next} /> : <TodayRow label={t('Set up in Plan')} onClick={onPlan} />}
  </section>)
}
