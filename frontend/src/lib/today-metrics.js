// The numbers a Today screen shows, each read from the engine that already owns it and turned
// into display text. A number the profile has no data for is null, never 0: the screen leaves
// that module out rather than reporting a zero nobody earned.
import { EXIDX } from './exercises.js'
import { DAYS, exerciseNameText, fmtNum, fmtVol, isoOf, startOfWeek, weekStartOf } from './format.js'
import { effectiveRoutineIds, workoutVolume } from './history.js'
import { t, tn } from './i18n.js'
import { latestMuscleTraining } from './muscle-recency.js'
import { MUSCLE_NAME, musclesOf } from './muscles.js'
import { e1rmSeries } from './onerm.js'

const HOUR = 3600000
const SESSIONS_SHOWN = 5
const LOOKBACK_DAYS = 84

const shiftDays = (iso, days) => {
  const d = new Date(iso + 'T12:00:00')
  d.setDate(d.getDate() + days)
  return isoOf(d)
}
const signed = (n, text) => (n > 0 ? '+' : '−') + text

/** The seven days of the week `iso` falls in, starting on the profile's first day. */
export function weekDays(S, iso) {
  const start = startOfWeek(iso, weekStartOf(S))
  const logged = new Set(S.workouts.map(w => w.d))
  return Array.from({ length: 7 }, (_, i) => {
    const day = shiftDays(isoOf(start), i)
    const planned = () => day > iso && effectiveRoutineIds(S, day, iso).length > 0
    const state = logged.has(day) ? 'done' : day === iso ? 'today' : planned() ? 'planned' : 'off'
    return { label: t(DAYS[new Date(day + 'T12:00:00').getDay()]), state }
  })
}

const leadMuscle = cfg => {
  const ex = EXIDX[cfg.id]
  const slug = ex && Object.entries(musclesOf(ex)).sort((a, b) => b[1] - a[1])[0]?.[0]
  return slug === 'cardiovascular system' ? null : slug
}

/** How long ago the main muscle of today's first exercise was last trained. Cardio has none. */
export function recoveryOf(S, routines, now) {
  const slug = routines.flatMap(r => r.ex || []).map(leadMuscle).find(Boolean)
  if (!slug) return null
  const last = latestMuscleTraining(S.workouts)[slug]
  if (last == null) return null
  const hours = Math.max(0, Math.floor((now - last) / HOUR))
  return {
    muscle: t(MUSCLE_NAME[slug]),
    elapsedLabel: hours < 96 ? hours + 'h' : Math.floor(hours / 24) + 'd',
    source: 'workout-history-derived'
  }
}

/**
 * Weight moved this week so far, against last week up to the same weekday. Today counts only
 * once it is trained: until then last week's session on this weekday would read as a drop.
 */
export function volumeOf(S, iso) {
  const start = isoOf(startOfWeek(iso, weekStartOf(S)))
  const between = (from, to) => S.workouts.filter(w => w.d >= from && w.d <= to).reduce((sum, w) => sum + workoutVolume(w), 0)
  const volume = between(start, iso)
  if (!volume) return null
  const before = between(shiftDays(start, -7), shiftDays(iso, S.workouts.some(w => w.d === iso) ? -7 : -8))
  const percent = before ? Math.round((volume / before - 1) * 100) : 0
  return {
    valueLabel: volume >= 10000 ? fmtNum(Math.round(volume / 100) / 10) + 'K ' + S.unit : fmtVol(volume, S.unit),
    exactLabel: fmtVol(volume, S.unit),
    changeLabel: !before ? null : percent ? signed(percent, Math.abs(percent) + '%') : '0%'
  }
}

/** The most-trained lift of the last twelve weeks that has a trend to show. */
function mainLift(S, iso) {
  const since = shiftDays(iso, -LOOKBACK_DAYS)
  const ids = new Set(S.workouts.filter(w => w.d >= since && w.d <= iso).flatMap(w => (w.entries || []).map(e => e?.id)))
  let best = null
  for (const id of ids) {
    if (!EXIDX[id]) continue
    const points = e1rmSeries(S, id).filter(p => p.d >= since)
    if (points.length >= 2 && points.length > (best?.points.length || 0)) best = { id, points }
  }
  return best
}

const changeOf = (last, prev, unit) => {
  const load = last.w - prev.w, reps = last.r - prev.r
  if (load) return signed(load, fmtNum(Math.abs(load)) + ' ' + unit)
  return reps ? signed(reps, tn('{0} rep', '{0} reps', Math.abs(reps))) : null
}

/** The last sessions of one lift: today's first with a trend, else the most-trained one. */
export function progressOf(S, routines, iso) {
  let lift = null
  for (const { id } of routines.flatMap(r => r.ex || [])) {
    const points = EXIDX[id] ? e1rmSeries(S, id) : []
    if (points.length >= 2) { lift = { id, points }; break }
  }
  lift = lift || mainLift(S, iso)
  if (!lift) return null
  const shown = [...lift.points].sort((a, b) => a.t - b.t).slice(-SESSIONS_SHOWN)
  const loads = shown.map(p => p.w), min = Math.min(...loads), range = Math.max(...loads) - min
  const last = shown.at(-1)
  return {
    exercise: exerciseNameText(EXIDX[lift.id]), unit: S.unit, load: last.w, reps: last.r,
    changeLabel: changeOf(last, shown.at(-2), S.unit),
    sessions: shown.map(p => ({ load: p.w, heightPercent: range ? Math.round(28 + 58 * (p.w - min) / range) : 57 }))
  }
}
