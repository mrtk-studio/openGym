// The seven days of a calendar week as components/today/WeekTile draws them: Today browses the
// weeks, Plan shows this one.
import { todayISO, isoOf, weekStartOf, weekDayOffset } from './format.js'
import { effectiveRoutineIds } from './history.js'
import { dayNoteOf } from './day-notes.js'
import { t, dateLocale } from './i18n.js'

/** `offset` in weeks from this one → { days, range }; range is null for this week. */
export function weekStrip(S, offset = 0) {
  const today = new Date()
  // The first day of the shown week. Named for the role, not for Monday — which day that is
  // is the setting.
  const start = new Date(today)
  start.setDate(today.getDate() - weekDayOffset(today.getDay(), weekStartOf(S)) + offset * 7)
  const doneDays = new Set(S.workouts.map(w => w.d))
  const days = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i)
    const iso = isoOf(d)
    const eff = effectiveRoutineIds(S, iso).length > 0, ovr = S.dayPlan?.[iso] !== undefined, done = doneDays.has(iso)
    days.push({ key: iso, letter: d.toLocaleDateString(dateLocale(), { weekday: 'narrow' }), today: iso === todayISO(),
      // A day off with a note (#261) reads as excused, not as a plan that went by.
      state: done ? 'done' : dayNoteOf(S, iso) ? 'noted' : ovr && eff ? 'ovr' : eff ? 'plan' : '',
      label: [d.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' }), done ? t('Completed') : eff ? t('Planned') : ''].filter(Boolean).join(', ') })
  }
  const end = new Date(start); end.setDate(start.getDate() + 6)
  const short = d => `${d.getDate()} ${d.toLocaleDateString(dateLocale(), { month: 'short' })}`
  return { days, range: offset === 0 ? null : `${short(start)} – ${short(end)}` }
}
