// Plain JavaScript because the hosted function loads it too, and Vercel cannot load a .ts from there.
// @ts-check
// What a goal's numbers mean. The app and the hosted function both run this file.
/** @typedef {import('./types.ts').Day} Day */
/** @typedef {import('./types.ts').Goal} Goal */
/** @typedef {import('./types.ts').GoalUpdate} GoalUpdate */
/** @typedef {import('./types.ts').HeldReview} HeldReview */
/** @typedef {import('./types.ts').PlanLine} PlanLine */
/** @typedef {import('./types.ts').Progress} Progress */
/** @typedef {import('./types.ts').Side} Side */
/** @typedef {import('./types.ts').Status} Status */
/** @typedef {import('./types.ts').World} World */
/** @template T @typedef {import('./types.ts').Held<T>} Held */

const DAY_MS = 86_400_000
const DAYS_A_MONTH = 365.25 / 12
/** @param {Day} day */
const at = day => Date.parse(day + 'T00:00:00Z')

/** @param {unknown} x @returns {x is Day} */
export const isDay = x =>
  typeof x === 'string' && /^[12]\d{3}-\d\d-\d\d$/.test(x) && !Number.isNaN(at(x)) && new Date(at(x)).toISOString().slice(0, 10) === x
/** @param {Day} from @param {Day} to */
export const daysBetween = (from, to) => Math.round((at(to) - at(from)) / DAY_MS)
/** @param {Day} day @param {number} days @returns {Day} */
export const addDays = (day, days) => new Date(at(day) + days * DAY_MS).toISOString().slice(0, 10)

/** `month` is 1 to 12. @param {number} year @param {number} month @returns {Day} */
export function lastSunday(year, month) {
  const end = new Date(Date.UTC(year, month, 0))
  return addDays(end.toISOString().slice(0, 10), -end.getUTCDay())
}
/** @param {Day} day @param {number} months */
const sundayOf = (day, months) => {
  const month = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1 + months, 1))
  return lastSunday(month.getUTCFullYear(), month.getUTCMonth() + 1)
}
/** The newest review day that has come. @param {Day} today */
export const lastReviewDay = today => (sundayOf(today, 0) <= today ? sundayOf(today, 0) : sundayOf(today, -1))
/** @param {Day} today */
export const nextReviewDay = today => (sundayOf(today, 0) > today ? sundayOf(today, 0) : sundayOf(today, 1))

/** @param {Goal} goal @returns {PlanLine} */
export const currentPlan = goal => goal.plans.at(-1) ?? goal.plans[0]

/** The newest value by date. One entered late for an earlier day does not take over.
 * @param {Goal} goal @returns {GoalUpdate | null} */
export const latestUpdate = goal =>
  goal.updates.filter(u => !u.removed).reduce((best, u) => (!best || u.day >= best.day ? u : best), /** @type {GoalUpdate | null} */ (null))
/** @param {Goal} goal */
export const currentValue = goal => latestUpdate(goal)?.value ?? goal.plans[0].value

/** @param {Goal} goal */
const distance = goal => {
  const { target } = currentPlan(goal)
  return Math.max(0, goal.kind === 'down' ? currentValue(goal) - target : target - currentValue(goal))
}
/** @param {Goal} goal */
const stepsDone = goal => goal.steps.filter(s => s.done).length
/** @param {Goal} goal */
export const targetMet = goal =>
  goal.kind === 'steps' ? goal.steps.length > 0 && stepsDone(goal) === goal.steps.length : distance(goal) === 0

/** @param {Goal} goal @returns {Progress} */
export const progressOf = goal =>
  goal.kind === 'steps' ? { done: stepsDone(goal), of: goal.steps.length } : { left: distance(goal) }

/** 0 to 1. @param {Goal} goal */
export function partDone(goal) {
  if (goal.kind === 'steps') return goal.steps.length ? stepsDone(goal) / goal.steps.length : 0
  const whole = Math.abs(goal.plans[0].value - currentPlan(goal).target)
  return whole ? Math.min(1, Math.max(0, 1 - distance(goal) / whole)) : 1
}

/** Null when there is no date to compare with.
 * @param {Goal} goal @param {Day} today @returns {Status | null} */
export function statusOf(goal, today) {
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

/** What it takes from here, or null when there is no date ahead to reach.
 * @param {Goal} goal @param {Day} today */
export function monthlyNeed(goal, today) {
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
 * @param {Goal} goal @returns {Goal}
 */
export function withMilestones(goal) {
  const values = goal.updates.filter(u => !u.removed).sort((a, b) => a.day.localeCompare(b.day))
  return {
    ...goal,
    milestones: goal.milestones.map(m => ({
      ...m,
      reached: values.find(u => (goal.kind === 'down' ? u.value <= m.amount : u.value >= m.amount))?.day ?? null
    }))
  }
}

/** @param {Held<unknown>} x @param {Side} side */
export const onSide = (x, side) => x.shared === (side === 'ours')
/** The goals a review of that side goes through. @param {World} world @param {Side} side */
export const reviewedGoals = (world, side) =>
  world.goals.filter(g => onSide(g, side) && !g.deleted && g.doc.state === 'active')

/** Whether a side's newest review day still waits for an answer.
 * @param {World} world @param {Side} side @param {Day} today @returns {Day | null} */
export function reviewDue(world, side, today) {
  const due = lastReviewDay(today)
  if (world.reviews.some(r => onSide(r, side) && r.due === due && r.doc.outcome)) return null
  return reviewedGoals(world, side).some(g => daysBetween(g.doc.plans[0].day, due) >= 14) ? due : null
}
/** @param {World} world @param {Side} side @returns {HeldReview | null} */
export const lastFinished = (world, side) =>
  world.reviews.filter(r => onSide(r, side) && r.doc.outcome === 'finished').sort((a, b) => b.due.localeCompare(a.due))[0] ?? null

/** What an answer in a review was based on. When it changes, the answer is asked for again. @param {Goal} goal */
export const basisOf = goal => {
  const { target, due } = currentPlan(goal)
  return JSON.stringify([currentValue(goal), target, due, goal.steps.map(s => s.done)])
}

/** @param {string} id @param {HeldReview[]} reviews */
const reviewed = (id, reviews) =>
  reviews.some(r => r.doc.outcome === 'finished' && r.doc.items.some(i => i.goalId === id))
/** A shared goal is part of both people's history once a shared review with it is finished.
 * @param {Held<Goal>} goal @param {HeldReview[]} reviews */
export const canDelete = (goal, reviews) => !goal.shared || !reviewed(goal.id, reviews.filter(r => r.shared))
