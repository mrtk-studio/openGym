// Which goals a screen shows, and in what order.
import { currentPlan, onSide, reviewDue } from './rules.js'
import type { Day, Goal, GoalDraft, Held, Side, World } from './types.ts'

const byDue = (a: Held<Goal>, b: Held<Goal>) => (currentPlan(a.doc).due ?? '9999').localeCompare(currentPlan(b.doc).due ?? '9999')
const running = (g: Held<Goal>) => !g.deleted && (g.doc.state === 'active' || g.doc.state === 'paused')

export const findGoal = (world: World | null, id: string) => world?.goals.find(g => g.id === id && !g.deleted) ?? null
export const listed = (world: World, side: Side) => world.goals.filter(g => onSide(g, side) && running(g)).sort(byDue)
export const closed = (world: World) => world.goals.filter(g => !running(g))
export const activeCount = (world: World | null) => world?.goals.filter(g => !g.deleted && g.doc.state === 'active').length ?? 0

/** On Today: the shared ones, and private ones only where their owner switched that on. */
export const forToday = (world: World) => world.goals.filter(g => running(g) && g.doc.state === 'active' && (g.shared || g.doc.onToday)).sort(byDue)
/** Which review Today may mention: a private one only when that person shows a private goal there. */
export function reviewForToday(world: World, today: Day): Side | null {
  if (reviewDue(world, 'ours', today)) return 'ours'
  return forToday(world).some(g => !g.shared) && reviewDue(world, 'mine', today) ? 'mine' : null
}

/** The form's starting text when editing. */
export function draftOf({ shared, doc }: Held<Goal>): GoalDraft {
  const plan = currentPlan(doc)
  return {
    name: doc.name, side: shared ? 'ours' : 'mine', kind: doc.kind, unit: doc.unit, why: doc.why, start: doc.plans[0].value, target: plan.target,
    startDay: doc.plans[0].day, due: plan.due, steps: doc.steps.map(({ id, label, due }) => ({ id, label, due })),
    milestones: doc.milestones.map(({ id, amount, due }) => ({ id, amount, due }))
  }
}
