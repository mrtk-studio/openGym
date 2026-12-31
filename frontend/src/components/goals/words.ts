// The only place where a goal's codes and values become words, in the language the app is in.
import { dateLocale, t, tn } from '../../lib/i18n.js'
import type { ActionResult, Day, Decision, GoalEvent, GoalKind, GoalState, PlanChange, Progress, Status } from '../../lib/goals/types.ts'

/** What a field that wants an amount says when it cannot read one. */
export const notNumber = (): string => t('Enter a number, such as {0}', whole(7400))
const whole = (n: number) => Math.round(n).toLocaleString(dateLocale())
/** Whole dollars or units; what was typed is kept in full. */
export const amountText = (n: number, unit: string): string =>
  unit !== '$' ? `${whole(n)} ${unit}` : /^(fr|es|de|it|pt|pl|ru|uk)/.test(dateLocale()) ? `${whole(n)}\u00a0$` : '$' + whole(n)
/** For a field: with its cents, and without thousands separators. */
export const typedText = (n: number): string => (dateLocale().startsWith('fr') ? String(n).replace('.', ',') : String(n))

const dateText = (day: Day, options: Intl.DateTimeFormatOptions) => {
  const text = new Date(day + 'T00:00:00Z').toLocaleDateString(dateLocale(), { timeZone: 'UTC', ...options })
  return dateLocale().startsWith('fr') ? text.replace(/(^| )1(?= )/, '$11er') : text
}
/** "20 April", with the year when it is not the one we are in. */
export const dayText = (day: Day, today: Day): string =>
  dateText(day, { month: 'long', day: 'numeric', ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) })
export const weekdayText = (day: Day): string => dateText(day, { weekday: 'long', month: 'long', day: 'numeric' })
export const monthText = (day: Day): string => dateText(day, { month: 'long' })

export function statusText(s: Status | null, unit: string): string | null {
  switch (s?.k) {
    case 'on-track': return t('On track')
    case 'past-date': return t('Past its date')
    case 'update-needed': return t('Update needed')
    case 'reached': return t('Target reached')
    case 'steps-done': return t('All steps done')
    case 'paused': return t('Paused')
    case 'behind': return t('Behind by {0}', amountText(s.by, unit))
    case 'steps-late': return tn('{0} step late', '{0} steps late', s.n)
    default: return null
  }
}
export const stateText = (s: GoalState): string => ({ active: t('Active'), paused: t('Paused'), reached: t('Reached'), dropped: t('Dropped') })[s]
export const decisionText = (d: Decision): string => ({ keep: t('Keep as is'), adjust: t('Adjust'), pause: t('Pause'), drop: t('Drop') })[d]
export const resultText = (r: ActionResult): string => ({ done: t('Done'), partly: t('Partly'), 'not-done': t('Not done') })[r]

export const progressText = (p: Progress, kind: GoalKind, unit: string): string =>
  'of' in p ? t('{0} of {1} steps', p.done, p.of) : kind === 'down' ? t('{0} left', amountText(p.left, unit)) : t('{0} to go', amountText(p.left, unit)).replace(/^\p{Ll}/u, (c: string) => c.toUpperCase())

export function changeText({ target, due }: PlanChange, unit: string, today: Day): string {
  const say = (d: Day | null) => (d ? dayText(d, today) : t('no date'))
  return [
    target && t('Target {0} to {1}', amountText(target[0], unit), amountText(target[1], unit)),
    due && t('Date moved from {0} to {1}', say(due[0]), say(due[1]))
  ].filter(Boolean).join('. ')
}
export function eventText(e: GoalEvent, unit: string, today: Day): string {
  switch (e.k) {
    case 'plan': return changeText(e, unit, today)
    case 'correct': return t('Corrected {0} from {1} to {2}', amountText(e.value[0], unit), dayText(e.of, today), amountText(e.value[1], unit))
    case 'remove': return t('Removed {0} from {1}', amountText(e.value, unit), dayText(e.of, today))
    case 'step': return e.done ? t('{0} done', e.label) : t('{0} marked not done, was done {1}', e.label, dayText(e.was ?? e.day, today))
    case 'share': return t('Shared')
    case 'state': return e.to === 'active' ? (e.from === 'paused' ? t('Resumed') : t('Reopened')) : e.to === 'reached' ? t('Marked as reached') : stateText(e.to)
  }
}
