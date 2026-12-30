// Sample profiles for the today-*.test.js files. Nothing in the app imports this.
export const NOW = Date.parse('2026-12-30T18:00:00')   // a Wednesday
export const ISO = '2026-12-30'
export const bench = { id: '0025', sets: 3, reps: 8, mode: 'reps', prog: 'linear' }
export const push = { id: 'push', name: 'Push', ex: [bench] }

/** One logged hour of the Push routine: three sets of `r` at `w`, against a target of 8. */
export const log = (d, w, r, over = {}) => ({
  id: 'w-' + d, d, start: Date.parse(d + 'T18:00:00'), end: Date.parse(d + 'T19:00:00'),
  routineId: 'push', routineIds: ['push'], name: 'Push',
  entries: [{ id: '0025', target: { sets: 3, reps: 8, weight: w }, sets: Array.from({ length: 3 }, () => ({ w, r, done: true })) }],
  ...over
})

export const profile = (over = {}) => ({
  unit: 'kg', routines: [push], week: { 3: ['push'] }, dayPlan: {}, bodyweight: [], customEx: [],
  queue: null, active: null, workouts: [], ...over
})
