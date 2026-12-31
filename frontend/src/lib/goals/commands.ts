// Every change to a goal or a review. The hosted function applies one to the newest documents, so
// two people changing the same goal at once are both kept. Only fields named here are ever stored.
import { parseMoney } from './money.ts'
import {
  basisOf, canDelete, currentPlan, currentValue, daysBetween, isDay, lastFinished, latestUpdate, onSide, progressOf, reviewDue, reviewedGoals,
  statusOf, withMilestones
} from './rules.ts'
import type {
  Command, Day, Goal, GoalDraft, GoalEvent, GoalKind, GoalState, Held, Outcome, PlanChange, Refused, Review, ReviewDraft, ReviewItem,
  ReviewItemDraft, Side, World, Write
} from './types.ts'

class No extends Error {
  why: Refused
  constructor(why: Refused) { super(why); this.why = why }
}
const no = (why: Refused): never => { throw new No(why) }
const need = (ok: unknown) => { if (!ok) no('invalid') }

const NAME = 80, NOTE = 2000, SHORT = 40, LINES = 50, MOST = 1e12, CMDS = 20
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const text = (x: unknown, max: number): string => (typeof x === 'string' && x.length <= max ? x : no('invalid'))
const words = (x: unknown, max: number): string => text(x, max).trim() || no('invalid')
const key = (x: unknown): string => (typeof x === 'string' && /^[\w-]{1,80}$/.test(x) ? x : no('invalid'))
const amount = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= MOST ? x : no('invalid'))
const day = (x: unknown): Day => (isDay(x) ? x : no('invalid'))
const dayOrNone = (x: unknown): Day | null => (x === null ? null : day(x))
const flag = (x: unknown): boolean => (typeof x === 'boolean' ? x : no('invalid'))
const list = (x: unknown): Record<string, unknown>[] => {
  need(Array.isArray(x) && x.length <= LINES && x.every(isObject))
  return x as Record<string, unknown>[]
}
const oneOf = <T extends string>(x: unknown, all: readonly T[]): T => (all.includes(x as T) ? (x as T) : no('invalid'))
const typed = (x: string): number => amount(parseMoney(x))
const between = (a: number, x: number, b: number) => x >= Math.min(a, b) && x <= Math.max(a, b)

const KINDS = ['down', 'up', 'steps'] as const
const STATES = ['active', 'paused', 'reached', 'dropped'] as const
const SIDES = ['ours', 'mine'] as const
const DECISIONS = ['keep', 'adjust', 'pause', 'drop'] as const
const RESULTS = ['done', 'partly', 'not-done'] as const

/** The form, checked. `old` is the goal it changes: what was left as it was is not questioned. */
function goalDraft(raw: unknown, today: Day, old?: Goal): GoalDraft {
  if (!isObject(raw)) return no('invalid')
  const kind = old?.kind ?? oneOf<GoalKind>(raw.kind, KINDS)
  const numbers = kind !== 'steps'
  const start = old ? old.plans[0].value : numbers ? amount(raw.start) : 0
  const target = numbers ? amount(raw.target) : 0
  const startDay = old ? old.plans[0].day : day(raw.startDay)
  const due = dayOrNone(raw.due)
  const plan = old && currentPlan(old)
  need(startDay <= today)
  need(due === null || due > today || due === plan?.due)
  const from = old ? currentValue(old) : start
  need(!numbers || target === plan?.target || (kind === 'down' ? target < from : target > from))
  const ids = new Set<string>()
  const fresh = (x: unknown) => { const id = key(x); need(!ids.has(id)); ids.add(id); return id }
  const steps = numbers ? [] : list(raw.steps).map(s => ({ id: fresh(s.id), label: words(s.label, NAME), due: dayOrNone(s.due) }))
  need(numbers || steps.length)
  const milestones = !numbers ? [] : list(raw.milestones).map(m => {
    const mark = { id: fresh(m.id), amount: amount(m.amount), due: dayOrNone(m.due) }
    need(between(start, mark.amount, target) || old?.milestones.some(o => o.id === mark.id && o.amount === mark.amount))
    return mark
  })
  return {
    name: words(raw.name, NAME), side: old ? 'mine' : oneOf<Side>(raw.side, SIDES), kind, unit: old?.unit ?? (numbers ? words(raw.unit, SHORT) : ''),
    why: text(raw.why, NOTE).trim(), start, target, startDay, due, steps, milestones
  }
}

/** A review's answers, checked, and only about goals and people of that side. */
function reviewDraft(raw: unknown, goals: Held<Goal>[], people: string[], actions: string[]): ReviewDraft {
  if (!isObject(raw) || !isObject(raw.results) || !isObject(raw.items) || !isObject(raw.actions)) return no('invalid')
  const { results, items, actions: next } = raw as { [k: string]: Record<string, unknown> }
  const pick = <T>(from: Record<string, unknown> | undefined, ids: string[], read: (x: unknown) => T): Record<string, T> =>
    Object.fromEntries(ids.filter(id => from && Object.hasOwn(from, id)).map(id => [id, read(from![id])]))
  return {
    page: raw.page === null ? null : text(raw.page, NAME),
    results: pick(results, actions, x => oneOf(x, RESULTS)),
    actions: pick(next, people, x => text(x, NOTE)),
    items: pick(items, goals.map(g => g.id), (x): ReviewItemDraft => {
      if (!isObject(x) || !Array.isArray(x.ticked) || x.ticked.length > LINES) return no('invalid')
      return {
        basis: text(x.basis, NOTE), value: text(x.value, SHORT), ticked: x.ticked.map(key), helped: text(x.helped, NOTE), hindered: text(x.hindered, NOTE),
        decision: x.decision === null ? null : oneOf(x.decision, DECISIONS), target: text(x.target, SHORT), due: text(x.due, SHORT)
      }
    })
  }
}

type OnReview = Extract<Command, { review: string }>
const onReview = (cmd: Command): cmd is OnReview => cmd.do === 'review-draft' || cmd.do === 'review-finish' || cmd.do === 'review-skip'
type Said = GoalEvent extends infer E ? (E extends GoalEvent ? Omit<E, 'id' | 'day' | 'by'> : never) : never

function apply(world: World, cmd: Command, me: string): Write[] {
  const { today } = cmd
  let made = 0
  const newId = () => cmd.id + '-' + ++made
  const said = (goal: Goal, ...events: Said[]): Goal =>
    ({ ...goal, events: [...goal.events, ...events.map(e => ({ id: newId(), day: today, by: me, ...e }) as GoalEvent)] })
  const took = <T extends { cmds: string[] }>(doc: T): T => ({ ...doc, cmds: [...doc.cmds, cmd.id].slice(-CMDS) })
  const save = (g: Held<Goal>, doc: Goal, more: { shared?: boolean; deleted?: boolean } = {}): Write[] =>
    [{ kind: 'goal', id: g.id, over: g.rev, shared: g.shared, deleted: false, doc: took(doc), ...more }]

  /** A changed target or date starts a new line from where things stand today. */
  const replan = (goal: Goal, target: number, due: Day | null): { goal: Goal; change: PlanChange | null } => {
    const plan = currentPlan(goal)
    if (plan.target === target && plan.due === due) return { goal, change: null }
    const change: PlanChange = {
      ...(plan.target === target ? {} : { target: [plan.target, target] }), ...(plan.due === due ? {} : { due: [plan.due, due] })
    }
    return { goal: said({ ...goal, plans: [...goal.plans, { day: today, value: currentValue(goal), target, due, by: me }] }, { k: 'plan', ...change }), change }
  }
  const toState = (goal: Goal, to: GoalState): Goal => said({
    ...goal, state: to, setback: false,
    plans: to === 'active' ? [...goal.plans, { ...currentPlan(goal), day: today, value: currentValue(goal), by: me }] : goal.plans
  }, { k: 'state', from: goal.state, to })
  const withUpdate = (goal: Goal, value: number, on: Day, note: string): Goal => withMilestones({
    ...goal, updates: [...goal.updates, { id: newId(), day: on, value, note, by: me, was: null, removed: false }]
  })

  if (onReview(cmd)) return review(cmd)
  if (cmd.do === 'add') {
    const draft = goalDraft(cmd.draft, today), id = key(cmd.goal), shared = draft.side === 'ours'
    if (shared && !world.household) no('not-allowed')
    need(!world.goals.some(g => g.id === id))
    const doc: Goal = {
      name: draft.name, kind: draft.kind, unit: draft.unit, why: draft.why,
      plans: [{ day: draft.startDay, value: draft.start, target: draft.target, due: draft.due, by: me }], updates: [],
      steps: draft.steps.map(s => ({ ...s, done: null })), milestones: draft.milestones.map(m => ({ ...m, reached: null })),
      events: [], state: 'active', onToday: false, setback: false, cmds: []
    }
    return save({ id, shared, rev: 0, doc }, doc)
  }

  const which = key(cmd.goal), held = world.goals.find(g => g.id === which)
  if (!held || (held.deleted && cmd.do !== 'restore')) return no('missing')
  const goal = held.doc
  const mustBeOpen = () => { if (goal.state !== 'active' && goal.state !== 'paused') no('not-allowed') }

  switch (cmd.do) {
    case 'edit': {
      if (cmd.over !== held.rev) no('changed')
      const draft = goalDraft(cmd.draft, today, goal)
      return save(held, replan(withMilestones({
        ...goal, name: draft.name, why: draft.why, setback: false,
        steps: draft.steps.map(s => ({ ...s, done: goal.steps.find(old => old.id === s.id)?.done ?? null })),
        milestones: draft.milestones.map(m => ({ ...m, reached: null }))
      }), draft.target, draft.due).goal)
    }
    case 'update': {
      mustBeOpen()
      const value = amount(cmd.value), on = day(cmd.day), note = text(cmd.note, NOTE).trim()
      need(goal.kind !== 'steps' && on <= today && on >= goal.plans[0].day)
      const worse = goal.kind === 'down' ? value > currentValue(goal) : value < currentValue(goal)
      const newest = on >= (latestUpdate(goal)?.day ?? goal.plans[0].day)
      return save(held, withUpdate({ ...goal, setback: newest ? worse : goal.setback }, value, on, note))
    }
    case 'correct':
    case 'remove-update': {
      const old = goal.updates.find(u => u.id === cmd.update)
      if (!old) return no('missing')
      const value = cmd.do === 'correct' ? amount(cmd.value) : null
      if (value === null ? old.removed : value === old.value && !old.removed) return []
      if (old.removed) no('changed')
      const updates = goal.updates.map(u => (u !== old ? u : value === null ? { ...u, removed: true } : { ...u, value, was: u.was ?? u.value }))
      return save(held, said(withMilestones({ ...goal, updates, setback: false }),
        value === null ? { k: 'remove', of: old.day, value: old.value } : { k: 'correct', of: old.day, value: [old.value, value] }))
    }
    case 'step': {
      mustBeOpen()
      const step = goal.steps.find(s => s.id === cmd.step), done = flag(cmd.done)
      if (!step) return no('missing')
      if (!!step.done === done) return []
      return save(held, said({ ...goal, steps: goal.steps.map(s => (s === step ? { ...s, done: done ? today : null } : s)) },
        { k: 'step', label: step.label, done, was: step.done }))
    }
    case 'state': {
      const to = oneOf<GoalState>(cmd.state, STATES)
      return to === goal.state ? [] : save(held, toState(goal, to))
    }
    case 'keep-plan': return goal.setback ? save(held, { ...goal, setback: false }) : []
    case 'on-today': {
      const on = flag(cmd.on)
      if (held.shared) no('not-allowed')
      return on === goal.onToday ? [] : save(held, { ...goal, onToday: on })
    }
    case 'share':
      if (held.shared || !world.household) no('not-allowed')
      return save(held, said({ ...goal, onToday: false }, { k: 'share' }), { shared: true })
    case 'delete':
      if (!canDelete(held, world.reviews)) no('not-allowed')
      return save(held, goal, { deleted: true })
    case 'restore': return held.deleted ? save(held, goal) : []
    default: return no('invalid')
  }

  function review(cmd: OnReview): Write[] {
    const side = oneOf<Side>(cmd.side, SIDES), id = key(cmd.review), due = day(cmd.due)
    const before = world.reviews.find(r => onSide(r, side) && r.due === due)
    if (before?.doc.outcome || reviewDue(world, side, today) !== due) no('changed')
    if (cmd.do !== 'review-skip' && cmd.over !== (before?.rev ?? 0)) no('changed')
    const doc: Review = before?.doc ?? { outcome: null, draft: null, items: [], actions: [], notes: [], cmds: [] }
    const saveReview = (after: Review): Write =>
      ({ kind: 'review', id: before?.id ?? id, over: before?.rev ?? 0, shared: side === 'ours', due, doc: took(after) })
    if (cmd.do === 'review-skip') return [saveReview({ ...doc, outcome: 'skipped', draft: null })]

    const goals = reviewedGoals(world, side), last = lastFinished(world, side)
    const people = side === 'ours' ? world.people.map(p => p.id) : [me]
    const draft = reviewDraft(cmd.draft, goals, people, last?.doc.actions.map(a => a.id) ?? [])
    if (cmd.do === 'review-draft') return [saveReview({ ...doc, draft })]

    const items: ReviewItem[] = []
    const writes = goals.flatMap(g => {
      const entry = draft.items[g.id], { decision } = entry ?? {}
      if (!entry || !decision || entry.basis !== basisOf(g.doc)) return no('changed')
      const numbers = g.doc.kind !== 'steps'
      const ticked = g.doc.steps.filter(s => !s.done && entry.ticked.includes(s.id))
      let after = said({ ...g.doc, setback: false, steps: g.doc.steps.map(s => (ticked.includes(s) ? { ...s, done: today } : s)) },
        ...ticked.map((s): Said => ({ k: 'step', label: s.label, done: true, was: null })))
      // Left empty means it is still the same today, which counts as an update.
      if (numbers) after = withUpdate(after, entry.value.trim() ? typed(entry.value) : currentValue(g.doc), today, '')
      // Noted before the plan changes: a new line would read as on track.
      const stood = { progress: progressOf(after), status: statusOf(after, today) }
      let change: PlanChange | null = null
      if (decision === 'adjust') {
        const plan = currentPlan(after), now = currentValue(after)
        const target = numbers ? typed(entry.target) : plan.target, by = entry.due ? day(entry.due) : null
        need(target === plan.target || (after.kind === 'down' ? target < now : target > now))
        need(by === null || by === plan.due || by > today);
        ({ goal: after, change } = replan(after, target, by))
      }
      items.push({
        goalId: g.id, name: g.doc.name, kind: g.doc.kind, unit: g.doc.unit, ...stood,
        helped: entry.helped.trim(), hindered: entry.hindered.trim(), decision, change
      })
      if (decision === 'pause') after = toState(after, 'paused')
      if (decision === 'drop') after = toState(after, 'dropped')
      return save(g, after)
    })
    const actions = people.flatMap(by => {
      const what = draft.actions[by]?.trim()
      return what ? [{ id: newId(), by, text: what, result: null }] : []
    })
    if (last && Object.keys(draft.results).length) writes.push({
      kind: 'review', id: last.id, over: last.rev, shared: last.shared, due: last.due,
      doc: { ...last.doc, actions: last.doc.actions.map(a => ({ ...a, result: draft.results[a.id] ?? a.result })) }
    })
    return [saveReview({ ...doc, outcome: 'finished', draft: null, items, actions }), ...writes]
  }
}

/** What to save for a command, or why it cannot be done. One that was already taken saves nothing. */
export function runCommand(world: World, cmd: Command, { me, now }: { me: string; now: number }): Outcome {
  try {
    if (!isObject(cmd)) return no('invalid')
    key(cmd.id)
    // The person's own day, which can be the one before or after the server's.
    need(Math.abs(daysBetween(new Date(now).toISOString().slice(0, 10), day(cmd.today))) <= 1)
    if ([...world.goals, ...world.reviews].some(x => x.doc.cmds.includes(cmd.id))) return { ok: true, writes: [] }
    return { ok: true, writes: apply(world, cmd, me) }
  } catch (e) {
    if (e instanceof No) return { ok: false, why: e.why }
    throw e
  }
}
