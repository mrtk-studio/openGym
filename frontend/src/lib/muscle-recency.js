import { EXIDX } from './exercises.js'
import { workoutAt } from './history.js'
import { musclesOf } from './muscles.js'
import { isWarmupRow } from './workout-model.js'

/** When each muscle was last trained, in ms by slug. A muscle never trained has no key. */
export function latestMuscleTraining(workouts) {
  const latest = {}
  for (const workout of workouts || []) {
    const timestamp = workoutAt(workout)
    if (!Number.isFinite(timestamp)) continue
    for (const entry of workout.entries || []) {
      if (!(entry.sets || []).some(set => set?.done === true && !isWarmupRow(set))) continue
      const exercise = EXIDX[entry.id] || entry.exercise || entry
      for (const slug of Object.keys(musclesOf(exercise))) {
        if (latest[slug] == null || timestamp > latest[slug]) latest[slug] = timestamp
      }
    }
  }
  return latest
}
