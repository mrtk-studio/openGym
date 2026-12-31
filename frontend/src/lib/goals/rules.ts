// What a goal's numbers mean. The app and the hosted function both run this file.
import type { Day, Goal, GoalUpdate, Held, HeldReview, PlanLine, Progress, Side, Status, World } from './types.ts'

const DAY_MS = 86_400_000
const DAYS_A_MONTH = 365.25 / 12
const at = (day: Day) => Date.parse(day + 'T00:00:00Z')

export const isDay = (x: unknown): x is Day =>
  typeof x === 'string' && /^[12]\d{3}-\d\d-\d\d$/.test(x) && !Number.isNaN(at(x)) && new Date(at(x)).toISOString().slice(0, 10) === x
export const daysBetween = (from: Day, to: Day) => Math.round((at(to) - at(from)) / DAY_MS)
export const addDays = (day: Day, days: number): Day => new Date(at(day) + days * DAY_MS).toISOString().slice(0, 10)

/** `month` is 1 to 12. */
export function lastSunday(year: number, month: number): Day {
  const end = new Date(Date.UTC(year, month, 0))
  return addDays(end.toISOString().slice(0, 10), -end.getUTCDay())
}
const sundayOf = (day: Day, months: number) => {
  const month = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1 + months, 1))
  return lastSunday(month.getUTCFullYear(), month.getUTCMonth() + 1)
}
/** The newest review day that has come. */
export const lastReviewDay = (today: Day) => (sundayOf(today, 0) <= today ? sundayOf(today, 0) : sundayOf(today, -1))
export const nextReviewDay = (today: Day) => (sundayOf(today, 0) > today ? sundayOf(today, 0) : sundayOf(today, 1))

export const currentPlan = (goal: Goal): PlanLine => goal.plans.at(-1) ?? goal.plans[0]

/** The newest value by date. One entered late for an earlier day does not take over. */
export const latestUpdate = (goal: Goal): GoalUpdate | null =>
  goal.updates.filter(u => !u.removed).reduce<GoalUpdate | null>((best, u) => (!best || u.day >= best.day ? u : best), null)
export const currentValue = (goal: Goal) => latestUpdate(goal)?.value ?? goal.plans[0].value

const distance = (goal: Goal) => {
  const { target } = currentPlan(goal)
  return Math.max(0, goal.kind === 'down' ? currentValue(goal) - target : target - currentValue(goal))
}
const stepsDone = (goal: Goal) => goal.steps.filter(s => s.done).length
export const targetMet = (goal: Goal) =>
  goal.kind === 'steps' ? goal.steps.length > 0 && stepsDone(goal) === goal.steps.length : distance(goal) === 0

export const progressOf = (goal: Goal): Progress =>
  goal.kind === 'steps' ? { done: stepsDone(goal), of: goal.steps.length } : { left: distance(goal) }

/** 0 to 1. */
export function partDone(goal: Goal): number {
  if (goal.kind === 'steps') return goal.steps.length ? stepsDone(goal) / goal.steps.length : 0
  const whole = Math.abs(goal.plans[0].value - currentPlan(goal).target)
  return whole ? Math.min(1, Math.max(0, 1 - distance(goal) / whole)) : 1
}

/** Null when there is no date to compare with. */
export function statusOf(goal: Goal, today: Day): Status | null {
  if (goal.state === 'paused') return { k: 'paused' }
  if (goal.state !== 'active') return null
  if (targetMet(goal)) return { k: goal.kind === 'steps' ? 'steps-done' : 'reached' }
  const plan = currentPlan(goal)
  if (plan.due && plan.due < today) return { k: 'past-date' }
  if (goal.kind === 'steps') {
    const late = goal.steps.filter(s => !s.done && s.due && s.due < today).length
    if (late) return { k: 'steps-late', n: late }
    return plan.due || goal.steps.some(s => s.due) ? { k: 'on-track' } : null
  }
  if (!plan.due) return null
  // Compared on the day of the last value: judged by today, everyone falls behind before an update.
  const valueDay = latestUpdate(goal)?.day ?? plan.day
  const day = valueDay < plan.day ? plan.day : valueDay
  if (daysBetween(day, today) > 45) return { k: 'update-needed' }
  const share = Math.min(1, daysBetween(plan.day, day) / Math.max(1, daysBetween(plan.day, plan.due)))
  const expected = plan.value + (plan.target - plan.value) * share
  const behind = goal.kind === 'down' ? currentValue(goal) - expected : expected - currentValue(goal)
  return Math.round(behind) > 0 && behind - 0.05 * Math.abs(plan.target - plan.value) > 1e-6
    ? { k: 'behind', by: Math.round(behind) }
    : { k: 'on-track' }
}

/** What it takes from here, or null when there is no date ahead to reach. */
export function monthlyNeed(goal: Goal, today: Day): { amount: number; monthly: boolean } | null {
  const { due } = currentPlan(goal)
  if (goal.kind === 'steps' || !due || due < today || distance(goal) === 0) return null
  const months = daysBetween(today, due) / DAYS_A_MONTH
  return months < 1
    ? { amount: Math.ceil(distance(goal)), monthly: false }
    : { amount: Math.ceil(distance(goal) / months), monthly: true }
}

/**
 * Each milestone is reached on the first day a value got there. A later setback changes nothing,
 * while a corrected or removed number is no longer counted.
 */
export function withMilestones(goal: Goal): Goal {
  const values = goal.updates.filter(u => !u.removed).sort((a, b) => a.day.localeCompare(b.day))
  return {
    ...goal,
    milestones: goal.milestones.map(m => ({
      ...m,
      reached: values.find(u => (goal.kind === 'down' ? u.value <= m.amount : u.value >= m.amount))?.day ?? null
    }))
  }
}

export const onSide = (x: Held<unknown>, side: Side) => x.shared === (side === 'ours')
/** The goals a review of that side goes through. */
export const reviewedGoals = (world: World, side: Side) =>
  world.goals.filter(g => onSide(g, side) && !g.deleted && g.doc.state === 'active')

/** Whether a side's newest review day still waits for an answer. */
export function reviewDue(world: World, side: Side, today: Day): Day | null {
  const due = lastReviewDay(today)
  if (world.reviews.some(r => onSide(r, side) && r.due === due && r.doc.outcome)) return null
  return reviewedGoals(world, side).some(g => daysBetween(g.doc.plans[0].day, due) >= 14) ? due : null
}
export const lastFinished = (world: World, side: Side): HeldReview | null =>
  world.reviews.filter(r => onSide(r, side) && r.doc.outcome === 'finished').sort((a, b) => b.due.localeCompare(a.due))[0] ?? null

/** What an answer in a review was based on. When it changes, the answer is asked for again. */
export const basisOf = (goal: Goal): string => {
  const { target, due } = currentPlan(goal)
  return JSON.stringify([currentValue(goal), target, due, goal.steps.map(s => s.done)])
}

const reviewed = (id: string, reviews: HeldReview[]) =>
  reviews.some(r => r.doc.outcome === 'finished' && r.doc.items.some(i => i.goalId === id))
/** A shared goal is part of both people's history once a review with it is finished. */
export const canDelete = (goal: Held<Goal>, reviews: HeldReview[]) => !goal.shared || !reviewed(goal.id, reviews)
