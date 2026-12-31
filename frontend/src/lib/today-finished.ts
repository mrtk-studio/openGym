// What Today says about a workout that is done: its name, how long it took and its sets.
import { workoutDuration } from './history.js'
import { t } from './i18n.js'
import type { Workout } from '../types/model.ts'

export function finishedDay(w: Workout): { name: string; minutes: number | null; sets: number } {
  const minutes = Math.round(workoutDuration(w) / 60000)
  const sets = (w.entries || []).reduce((n, e) => n + (e.sets || []).filter(s => {
    const sides = s.sides as { L?: { done?: boolean }; R?: { done?: boolean } } | undefined
    return s.done || sides?.L?.done || sides?.R?.done
  }).length, 0)
  return { name: w.name || t('Workout'), minutes: minutes > 0 ? minutes : null, sets }
}
