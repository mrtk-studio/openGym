import { describe, expect, it } from 'vitest'
import { currentValue, lastReviewDay, lastSunday, monthlyNeed, nextReviewDay, partDone, progressOf, reviewDue, statusOf, withMilestones } from './rules.ts'
import type { Goal, GoalUpdate, Held, World } from './types.ts'

const update = (day: string, value: number, removed = false): GoalUpdate => ({ id: day, day, value, note: '', by: 'ann', was: null, removed })
/** 1,000 to 0 over 100 days: 10 a day. */
const goal = (updates: GoalUpdate[] = [], more: Partial<Goal> = {}): Goal => ({
  name: 'Debt', kind: 'down', unit: '$', why: '', plans: [{ day: '2027-01-01', value: 1000, target: 0, due: '2027-04-11', by: 'ann' }],
  updates, steps: [], milestones: [], events: [], state: 'active', onToday: false, setback: false, cmds: [], ...more
})
const line = (more: object): Goal['plans'] => [{ day: '2027-01-01', value: 1000, target: 0, due: '2027-04-11', by: 'ann', ...more }]

describe('status', () => {
  it('compares on the day of the last value, so waiting for an update is not falling behind', () => {
    expect(statusOf(goal([update('2027-01-11', 900)]), '2027-02-09')).toEqual({ k: 'on-track' })
  })
  it('says behind only past 5 % of the whole distance', () => {
    expect(statusOf(goal([update('2027-01-11', 950)]), '2027-01-11')).toEqual({ k: 'on-track' })
    expect(statusOf(goal([update('2027-01-11', 960)]), '2027-01-11')).toEqual({ k: 'behind', by: 60 })
  })
  it('never says behind by 0', () => {
    expect(statusOf(goal([update('2027-01-11', 4.9)], { plans: line({ value: 5 }) }), '2027-01-11')).toEqual({ k: 'on-track' })
  })
  it('asks for an update after 45 days', () => {
    const old = goal([update('2027-01-11', 900)])
    expect(statusOf(old, '2027-02-25')).toEqual({ k: 'on-track' })
    expect(statusOf(old, '2027-02-26')).toEqual({ k: 'update-needed' })
  })
  it('says a missed date plainly, and nothing without a date', () => {
    expect(statusOf(goal([update('2027-04-10', 100)]), '2027-04-12')).toEqual({ k: 'past-date' })
    expect(statusOf(goal([], { plans: line({ due: null }) }), '2027-04-12')).toBeNull()
  })
  it('counts late steps, and knows when all are done', () => {
    const steps = [{ id: 'a', label: 'A', due: '2027-01-05', done: null }]
    expect(statusOf(goal([], { kind: 'steps', steps }), '2027-01-06')).toEqual({ k: 'steps-late', n: 1 })
    expect(statusOf(goal([], { kind: 'steps', steps }), '2027-01-05')).toEqual({ k: 'on-track' })
    expect(statusOf(goal([], { kind: 'steps', steps: [{ ...steps[0]!, done: '2027-01-04' }] }), '2027-01-06')).toEqual({ k: 'steps-done' })
  })
  it('says paused and reached, and nothing of a closed goal', () => {
    expect(statusOf(goal([], { state: 'paused' }), '2027-01-02')).toEqual({ k: 'paused' })
    expect(statusOf(goal([update('2027-03-01', 0)]), '2027-04-20')).toEqual({ k: 'reached' })
    expect(statusOf(goal([], { state: 'dropped' }), '2027-01-02')).toBeNull()
  })
})

describe('values', () => {
  it('ignores an earlier day entered late, and falls back to the start when nothing is left', () => {
    expect(currentValue(goal([update('2027-02-01', 700), update('2027-01-15', 850)]))).toBe(700)
    expect(currentValue(goal([update('2027-02-01', 700, true)]))).toBe(1000)
  })
  it('measures progress, between none and all of it', () => {
    expect(progressOf(goal([update('2027-02-01', 700)]))).toEqual({ left: 700 })
    expect(partDone(goal([update('2027-02-01', 700)]))).toBeCloseTo(0.3)
    expect(partDone(goal([update('2027-02-01', 1200)]))).toBe(0)
    expect(partDone(goal([update('2027-02-01', -5)]))).toBe(1)
  })
  it('keeps a milestone through a setback, and not for a number that was wrong', () => {
    const milestones = [{ id: 'm', amount: 600, due: null, reached: null }]
    const at = (u: GoalUpdate[]) => withMilestones(goal(u, { milestones })).milestones[0]?.reached
    expect(at([update('2027-02-01', 550), update('2027-03-01', 700)])).toBe('2027-02-01')
    expect(at([update('2027-02-01', 550, true), update('2027-03-01', 700)])).toBeNull()
  })
  it('works out what it takes from the last real value, rounded up', () => {
    expect(monthlyNeed(goal([update('2027-01-11', 1100)]), '2027-01-11')).toEqual({ amount: 373, monthly: true })
    expect(monthlyNeed(goal([update('2027-04-01', 90)]), '2027-04-01')).toEqual({ amount: 90, monthly: false })
    expect(monthlyNeed(goal([update('2027-04-01', 0)]), '2027-04-01')).toBeNull()
  })
})

describe('review days', () => {
  it('finds last Sundays', () => {
    expect([1, 2, 3, 4].map(m => lastSunday(2027, m))).toEqual(['2027-01-31', '2027-02-28', '2027-03-28', '2027-04-25'])
  })
  it('stays due from that day until the next one', () => {
    expect(lastReviewDay('2027-04-24')).toBe('2027-03-28')
    expect(lastReviewDay('2027-04-25')).toBe('2027-04-25')
    expect(nextReviewDay('2027-04-25')).toBe('2027-05-30')
    expect(nextReviewDay('2027-12-31')).toBe('2028-01-30')
  })
  const world = (day: string, more: Partial<Goal> = {}, held: Partial<Held<Goal>> = {}): World => ({
    household: true, people: [], reviews: [], goals: [{ id: 'g', shared: true, rev: 1, deleted: null, doc: goal([], { plans: line({ day }), ...more }), ...held }]
  })
  it('is due for a goal that started 14 days before, not 13', () => {
    expect(reviewDue(world('2027-01-17'), 'ours', '2027-01-31')).toBe('2027-01-31')
    expect(reviewDue(world('2027-01-18'), 'ours', '2027-01-31')).toBeNull()
    expect(reviewDue(world('2027-01-17'), 'ours', '2027-01-30')).toBeNull()
  })
  it('is not due for the other side, a paused goal or a deleted one', () => {
    expect(reviewDue(world('2027-01-01'), 'mine', '2027-01-31')).toBeNull()
    expect(reviewDue(world('2027-01-01', { state: 'paused' }), 'ours', '2027-01-31')).toBeNull()
    expect(reviewDue(world('2027-01-01', {}, { deleted: '2027-01-20' }), 'ours', '2027-01-31')).toBeNull()
  })
  it('is over once finished or skipped, not while it is being filled in', () => {
    const w = world('2027-01-01')
    const with_ = (outcome: 'finished' | 'skipped' | null): World => ({ ...w, reviews: [{ id: 'r', shared: true, rev: 1, due: '2027-01-31', doc: { outcome, draft: null, items: [], actions: [], notes: [], cmds: [] } }] })
    expect(reviewDue(with_(null), 'ours', '2027-02-03')).toBe('2027-01-31')
    expect(reviewDue(with_('finished'), 'ours', '2027-02-03')).toBeNull()
    expect(reviewDue(with_('skipped'), 'ours', '2027-02-03')).toBeNull()
  })
})
