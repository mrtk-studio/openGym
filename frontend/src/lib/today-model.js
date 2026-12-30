// Everything a Today screen displays, worked out from the profile in one pass. Pure: it reads
// the state and the clock it is handed, writes nothing, and leaves training decisions to the
// engine (today-metrics.js, today-note.js). Whatever the profile has no data for is null.
import { EXIDX } from './exercises.js'
import { DAYN, exerciseNameText, fmtDate, isoOf } from './format.js'
import { effectiveRoutines, exLine, nextTrainingDay, streakWeeks, workoutDuration } from './history.js'
import { dateLocale, t } from './i18n.js'
import { MUSCLE_NAME, loadOfRoutine, musclesOf } from './muscles.js'
import { queueOf, weekTally } from './queue.js'
import { buildPlannedEntry } from './session-start.js'
import { speedUnitOf } from './speed.js'
import { progressOf, recoveryOf, volumeOf, weekDays } from './today-metrics.js'
import { todayNote } from './today-note.js'
import { isWarmupRow } from './workout-model.js'

const routineIdsOf = w => (Array.isArray(w.routineIds) ? w.routineIds : [w.routineId])
const heaviest = weights => Object.entries(weights).filter(([slug, w]) => w > 0 && MUSCLE_NAME[slug])
  .sort((a, b) => b[1] - a[1]).map(([slug]) => t(MUSCLE_NAME[slug]))
const capitalised = text => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * Today's routines, those `left` to train, and the session that finished them, if one did. The last session logged
 * today wins, so a second one names itself. Only once the plan is covered, though: a freestyle
 * session on a planned day, or the rotation's first session done when its next one is today's
 * too, still leaves something to do. A queue session is never covered by an earlier workout:
 * the queue only names one it does not count as done yet.
 */
export function todayStatus(S, iso) {
  const routines = effectiveRoutines(S, iso)
  const loggedToday = S.workouts.filter(w => w.d === iso)
  const queueIds = queueOf(S)?.ids || []
  const covered = id => !queueIds.includes(id) && loggedToday.some(w => routineIdsOf(w).includes(id))
  const left = routines.filter(r => !covered(r.id))
  return { routines, left, logged: (!left.length && loggedToday.at(-1)) || null }
}

/** The usual length of this session: the median of its last five, or null before the first. */
function usualDuration(S, routines) {
  const ids = routines.map(r => r.id).join('+')
  const minutes = S.workouts.filter(w => routineIdsOf(w).join('+') === ids)
    .map(w => Math.round(workoutDuration(w) / 60000)).filter(Boolean).slice(-5).sort((a, b) => a - b)
  return minutes.length ? t('{0} min', minutes[Math.floor(minutes.length / 2)]) : null
}

function exerciseOf(S, cfg) {
  const ex = EXIDX[cfg.id]
  const [target = '', ...secondary] = heaviest(musclesOf(ex))
  return {
    id: cfg.id, name: exerciseNameText(ex), target, secondary,
    equipment: ex.eq ? capitalised(t(ex.eq)) : '', prescription: exLine(cfg, S.unit, speedUnitOf(S))
  }
}

/** The exercise as the session will open it: at the weight and reps the engine prescribes. */
const opening = (S, cfg, routine) =>
  buildPlannedEntry(S, cfg, routine, { noProg: routine.excludeFromProgression === true }).target

const clock = ms => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

function sessionOf(active, now) {
  const work = e => (e?.sets || []).filter(s => !isWarmupRow(s))
  const entries = active.entries || []
  const current = entries[active.cur] || entries[0]
  const sets = work(current)
  const open = sets.findIndex(s => !s.done)
  return {
    // A past workout being logged has a day, not a running clock (as the workout screen shows it).
    elapsed: active.backfill ? fmtDate(active.d, true) : clock(now - active.start),
    exercise: current && EXIDX[current.id] ? exerciseNameText(EXIDX[current.id]) : '',
    set: open < 0 ? sets.length : open + 1, totalSets: sets.length,
    completedExercises: entries.filter(e => work(e).length && work(e).every(s => s.done)).length,
    totalExercises: entries.length
  }
}

/**
 * `now` is the clock in ms, `user` the signed-in user or null, and `pending` the Coach result
 * waiting for an answer (useCoachStatus), or null.
 */
export function todayModel(S, { now, user, pending }) {
  const iso = isoOf(new Date(now))
  const { routines, left, logged } = todayStatus(S, iso)
  // An open editor on a saved workout holds S.active too (lib/session-edit.js), but nobody is
  // training: the day is still whatever it was.
  const active = S.active && !S.active.editingWorkoutId ? S.active : null
  // While training, the screen is about that session, which need not be today's plan.
  const shown = active
    ? [{ name: active.name, ex: (active.entries || []).map(e => ({ ...e.target, id: e.id })) }]
    : routines.map(r => ({ ...r, ex: (r.ex || []).filter(cfg => EXIDX[cfg.id]).map(cfg => opening(S, cfg, r)) }))
  const exercises = shown.flatMap(r => r.ex || []).filter(cfg => EXIDX[cfg.id])
  const state = active ? 'active'
    : !S.routines.length && !S.workouts.length ? 'new'
      : exercises.length && !logged ? 'planned' : 'rest'
  const next = nextTrainingDay(S, iso)
  const { done, planned } = weekTally(S, iso)
  return {
    state,
    existing: {
      profile: {
        greeting: user ? t('Hi {0}', user.name) : 'openGym',
        initial: user?.name ? [...user.name][0].toUpperCase() : null,
        dateLabel: new Date(now).toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' })
      },
      routine: shown.length ? {
        name: shown.map(r => r.name).join(' + '),
        muscles: heaviest(loadOfRoutine({ ex: exercises }, EXIDX)).slice(0, 3).join(' · '),
        exerciseCount: exercises.length,
        durationLabel: active ? null : usualDuration(S, routines)
      } : null,
      exercises: exercises.map(cfg => exerciseOf(S, cfg)),
      rest: logged ? { title: t('Workout done'), detail: logged.name || '' } : { title: t('Rest day'), detail: '' },
      nextWorkout: next && { name: next.routines.map(r => r.name).join(' + '), whenLabel: t(DAYN[next.weekday]) },
      week: weekDays(S, iso),
      coach: todayNote(S, { routines, left, pending, now })
    },
    derived: {
      week: { done, goal: planned },
      recovery: recoveryOf(S, shown, now),
      volume: volumeOf(S, iso),
      streakWeeks: streakWeeks(S),
      progress: progressOf(S, shown, iso)
    },
    session: active && sessionOf(active, now)
  }
}
