// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest'
import { setLang } from '../../lib/i18n.js'
import type { GoalEvent, Status } from '../../lib/goals/types.ts'
import { amountText, dayText, eventText, progressText, statusText, weekdayText } from './words.ts'

afterEach(() => setLang('en'))
const flat = (s: string | null) => s?.replace(/[\u00a0\u202f]/g, ' ')
const statuses: Status[] = [
  { k: 'on-track' }, { k: 'past-date' }, { k: 'update-needed' }, { k: 'reached' }, { k: 'steps-done' }, { k: 'paused' }, { k: 'behind', by: 658 }, { k: 'steps-late', n: 1 }, { k: 'steps-late', n: 2 }
]
const at = { id: 'e', day: '2027-04-01', by: 'ann' }
const events: GoalEvent[] = [
  { ...at, k: 'plan', target: [10000, 8000], due: ['2027-12-31', null] }, { ...at, k: 'plan', due: [null, '2028-03-31'] }, { ...at, k: 'correct', of: '2027-02-28', value: [9800, 9700] },
  { ...at, k: 'remove', of: '2027-02-28', value: 9800 }, { ...at, k: 'step', label: 'Module 2', done: true, was: null }, { ...at, k: 'step', label: 'Module 2', done: false, was: '2027-02-27' },
  { ...at, k: 'state', from: 'active', to: 'paused' }, { ...at, k: 'state', from: 'paused', to: 'active' }, { ...at, k: 'state', from: 'dropped', to: 'active' },
  { ...at, k: 'state', from: 'active', to: 'reached' }, { ...at, k: 'state', from: 'active', to: 'dropped' }, { ...at, k: 'share' }
]
const all = () => [...statuses.map(s => statusText(s, '$')), ...events.map(e => eventText(e, '$', '2027-04-20'))].map(flat)

it('says every status and event in English', () => {
  expect(all()).toEqual([
    'On track', 'Past its date', 'Update needed', 'Target reached', 'All steps done', 'Paused', 'Behind by $658', '1 step late', '2 steps late',
    'Target $10,000 to $8,000. Date moved from 31 December to no date', 'Date moved from no date to 31 March 2028', 'Corrected $9,800 from 28 February to $9,700',
    'Removed $9,800 from 28 February', 'Module 2 done', 'Module 2 marked not done, was done 27 February',
    'Paused', 'Resumed', 'Reopened', 'Marked as reached', 'Dropped', 'Shared'
  ])
})
it('and none of them stays English in French', async () => {
  const english = all()
  await setLang('fr')
  all().forEach((s, i) => { expect(s).toBeTruthy(); expect(s).not.toBe(english[i]) })
  expect(flat(statusText({ k: 'behind', by: 7400 }, '$'))).toContain('7 400 $')
})
it('writes amounts, progress and days', async () => {
  expect(amountText(7400.5, '$')).toBe('$7,401')
  expect(amountText(12, 'books')).toBe('12 books')
  expect([progressText({ left: 8300 }, 'down', '$'), progressText({ left: 8300 }, 'up', '$'), progressText({ done: 1, of: 3 }, 'steps', '')]).toEqual(['$8,300 left', '$8,300 to go', '1 of 3 steps'])
  expect(dayText('2027-04-20', '2027-01-01')).toBe('20 April')
  await setLang('fr')
  expect(flat(amountText(7400, '$'))).toBe('7 400 $')
  expect([dayText('2027-02-01', '2027-01-01'), dayText('2027-02-11', '2027-01-01'), weekdayText('2027-08-01')]).toEqual(['1er février', '11 février', 'dimanche 1er août'])
  expect(flat(progressText({ left: 7000 }, 'up', '$'))).toBe('Encore 7 000 $')
})
