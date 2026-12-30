// The one short note a Today screen carries. It is worked out from the profile, so it is there
// with the Coach switched off, and it calls itself "Coach" only when the Coach really has
// something waiting. Weights are never decided here: the text is the reason the progression
// engine gives for the number today's session will open with.
import { applicable, markStale } from './coach.js'
import { EXIDX } from './exercises.js'
import { workoutAt } from './history.js'
import { exerciseNameFor, t, tn } from './i18n.js'
import { e1rmSeries } from './onerm.js'
import { buildPlannedEntry } from './session-start.js'

const DAY = 86400000
const RUN_LENGTH = 3      // rises in a row before it is worth a mention
const RUN_FRESH_DAYS = 21 // a run that ended longer ago than this is history, not news

// Sentence case, as Today writes an exercise everywhere else.
const nameOf = id => { const name = exerciseNameFor(EXIDX[id]); return name.charAt(0).toUpperCase() + name.slice(1) }
const training = (source, text) => ({ source, title: t('Training note'), text, cta: null, to: null })

function coachNote(S, pending) {
  let text = null
  if (pending?.kind === 'review') {
    const n = applicable(markStale(pending, S)).length
    if (n) text = tn('Coach has {0} suggestion for your plan.', 'Coach has {0} suggestions for your plan.', n)
  } else if (pending?.kind === 'create') text = t('Your plan is ready')
  else if (pending?.kind === 'debrief') text = t('Your workout review is ready.')
  return text && { source: 'coach', title: t('Coach'), text, cta: t('Review'), to: '/coach' }
}

/** What today's session does differently: a lift that backs off, else one that goes up. */
function progressionNote(S, routines) {
  let up = null
  for (const routine of routines) {
    const noProg = routine.excludeFromProgression === true
    for (const cfg of routine.ex || []) {
      if (!EXIDX[cfg.id]) continue
      const { plan } = buildPlannedEntry(S, cfg, routine, { noProg })
      if (!plan.why || (plan.kind !== 'deload' && plan.kind !== 'up')) continue
      const note = () => training('progression', t('{0}: {1}', nameOf(cfg.id), t(...plan.why)))
      if (plan.kind === 'deload') return note()
      up = up || note()
    }
  }
  return up
}

/** A lift whose estimated 1RM rose session after session, today's lifts first. */
function runNote(S, routines, now) {
  const since = now - RUN_FRESH_DAYS * DAY
  const recent = S.workouts.filter(w => workoutAt(w) >= since).reverse().flatMap(w => (w.entries || []).map(e => e?.id))
  for (const id of new Set([...routines.flatMap(r => (r.ex || []).map(c => c.id)), ...recent])) {
    if (!EXIDX[id]) continue
    const points = e1rmSeries(S, id).sort((a, b) => a.t - b.t)
    if (!(points.at(-1)?.t >= since)) continue
    let run = 0
    for (let i = points.length - 1; i > 0 && points[i].y > points[i - 1].y; i--) run++
    if (run >= RUN_LENGTH) return training('history', t('{0} is up {1} sessions in a row.', nameOf(id), run))
  }
  return null
}

/**
 * `routines` are today's and `left` those of them not trained yet (Home decides
 * that): advice about a session already logged comes too late. `pending` is the Coach
 * result waiting for an answer (useCoachStatus).
 */
export function todayNote(S, { routines, left, pending, now = Date.now() }) {
  return coachNote(S, pending)
    || (!S.workouts.length && training('start', t('Your progress will appear as you log workouts.')))
    || progressionNote(S, left)
    || runNote(S, routines, now)
    || null
}
