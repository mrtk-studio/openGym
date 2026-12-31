// What Today's Progress section and the hero's "About 58 min" show, read off the workout log and
// nothing else: past sessions as they were logged, never a prediction or a target.
import { metricEntriesForExercise, bestWeightForEntry, workoutDay, workoutDuration, workoutVolume } from './history.js'
import { betterWeight } from './exercises.js'
import { historyAs, currentDbLoad } from './dumbbells.js'
import { weekKey } from './format.js'

export const POINTS_MAX = 5
// A session left open overnight says nothing about how long the routine takes.
const LONGEST_MIN = 300

const byDay = list => [...list].sort((a, b) => String(workoutDay(a) || '').localeCompare(String(workoutDay(b) || '')) || (a.start || 0) - (b.start || 0))

function pointsOf(S, id) {
  const points = []
  for (const w of byDay(historyAs(S, id, currentDbLoad(S, id)).workouts)) {
    let best = null
    for (const { mode, entry, rows } of metricEntriesForExercise(w, id)) {
      if (mode !== 'reps') continue
      const load = bestWeightForEntry(entry)
      if (!(load > 0) || (best && betterWeight(id, best.w, load) !== load)) continue
      const reps = Math.max(0, ...rows.filter(s => !s.sides && Number(s.w) === load).map(s => Number(s.r) || 0))
      best = { d: workoutDay(w), w: load, r: reps || null }
    }
    if (best) points.push(best)
  }
  return points
}

/**
 * The best working weight of one exercise over its last sessions: the first of `preferred` (today's
 * exercises, in order) with at least two loaded sessions, else the most recently trained one.
 *   { id, points: [{ d, w, r }], best, change }
 *   best: over the whole history. change: how far the last sessions moved it, 0 when they did not.
 * null when no exercise has two sessions to compare.
 */
export function exerciseProgress(S, preferred = []) {
  const recent = byDay(S.workouts || []).slice(-8).reverse().flatMap(w => (w.entries || []).map(e => e.id))
  for (const id of new Set([...preferred, ...recent])) {
    const all = pointsOf(S, id)
    if (all.length < 2) continue
    const bestOf = list => list.reduce((b, p) => betterWeight(id, b, p.w), list[0].w)
    const best = bestOf(all), before = bestOf(all.slice(0, Math.max(1, all.length - POINTS_MAX + 1)))
    return { id, points: all.slice(-POINTS_MAX), best, change: Math.round((best - before) * 100) / 100 }
  }
  return null
}

/** How long these routines have taken together: the median of the last sessions of exactly them, in minutes, or null. */
export function usualMinutes(workouts, ids) {
  const key = list => [...list].sort().join('\n')
  const want = key(ids)
  if (!want) return null
  const mins = (workouts || [])
    .filter(w => key((Array.isArray(w.routineIds) ? w.routineIds : [w.routineId]).filter(Boolean)) === want)
    .map(w => Math.round(workoutDuration(w) / 60000))
    .filter(m => m > 0 && m <= LONGEST_MIN)
    .slice(-POINTS_MAX).sort((a, b) => a - b)
  return mins.length ? mins[Math.floor(mins.length / 2)] : null
}

/** Volume logged in the calendar week `day` falls in. */
export function volumeOfWeek(workouts, day, weekStart) {
  const wk = weekKey(day, weekStart)
  return (workouts || []).reduce((n, w) => (weekKey(w.d, weekStart) === wk ? n + workoutVolume(w) : n), 0)
}
