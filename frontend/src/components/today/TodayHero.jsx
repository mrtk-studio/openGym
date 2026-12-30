import Icon from '../Icon.jsx'
import { t } from '../../lib/i18n.js'
import { focusLine } from './focus.js'
import ExerciseStrip from './ExerciseStrip.jsx'

// A joined name up to this long reads as one title; beyond it, each routine gets its own line, so
// nothing needed to understand what is being started is ever cut off.
const JOIN_MAX = 22

// The Planned Today hero. A quiet surface led by the exercises themselves; Action Red is only the button.
// Presentation only — the names, count and focus are the effective routines' (views/Home.jsx,
// lib/today-session.js), and Start is whatever Home passes, the combined-session flow.
//
//   names      the routine names on today, in order (one or several)
//   count      exercises across all of them          focus   muscle slugs, may be empty
//   minutes    how long it usually takes, from the log (lib/today-progress.js), or null
//   exercises  the exercise configs of all of them, in order      onOpenExercise(ex)  a picture was tapped
//   side, cta  Plan's version: a word in place of the minutes, and the button's label on a quiet button
//   rescheduled / done   said only when true; done is the quieter variant and still starts another session
export default function TodayHero({ names, count, focus, minutes, exercises, rescheduled, done, side, cta, onStart, onOpenExercise }) {
  const joined = names.join(' + ')
  const stacked = names.length > 1 && joined.length > JOIN_MAX
  const size = joined.length > 24 ? 'sm' : joined.length > 14 ? 'md' : 'lg'
  const status = done ? t('Completed') : rescheduled ? t('Rescheduled') : null

  return <section className={'m1-hero' + (done ? ' done' : cta ? ' quiet' : '')} aria-label={t("Today's training")}>
    <div className="m1-hero-top">
      {stacked
        ? <ul className="m1-hero-names">{names.map((n, i) => <li key={i}>{n}</li>)}</ul>
        : <h2 className={'m1-hero-title ' + size}>{joined}</h2>}
      {(side || (minutes > 0 && !done)) && <span className="m1-hero-side">{side || t('About {0} min', minutes)}</span>}
    </div>
    <div className="m1-hero-meta">
      <span>{focusLine(count, focus)}</span>
      {status && <span className="vh"> · </span>}{status && <span className="m1-status">{done && <Icon name="checkCircle" />}{status}</span>}
    </div>
    <ExerciseStrip exercises={exercises} onOpen={onOpenExercise} />
    <button className="m1-hero-cta" onClick={onStart}>
      <Icon name="arrowRight" /><span>{cta || (done ? t('Start another session') : t('Start workout'))}</span>
    </button>
  </section>
}
