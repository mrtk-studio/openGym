// Plain JavaScript because the hosted function loads it too, and Vercel cannot load a .ts from there.
// @ts-check
// Every change to a goal or a review. The hosted function applies one to the newest documents, so
// two people changing the same goal at once are both kept. Only fields named here are ever stored.
import { parseMoney } from './money.js'
import {
  basisOf, canDelete, currentPlan, currentValue, daysBetween, isDay, lastFinished, latestUpdate, onSide, progressOf, reviewDue, reviewedGoals,
  statusOf, withMilestones
} from './rules.js'
/** @typedef {import('./types.ts').Command} Command */
/** @typedef {import('./types.ts').Day} Day */
/** @typedef {import('./types.ts').Goal} Goal */
/** @typedef {import('./types.ts').GoalDraft} GoalDraft */
/** @typedef {import('./types.ts').GoalEvent} GoalEvent */
/** @typedef {import('./types.ts').GoalKind} GoalKind */
/** @typedef {import('./types.ts').GoalState} GoalState */
/** @typedef {import('./types.ts').Outcome} Outcome */
/** @typedef {import('./types.ts').PlanChange} PlanChange */
/** @typedef {import('./types.ts').Refused} Refused */
/** @typedef {import('./types.ts').Review} Review */
/** @typedef {import('./types.ts').ReviewDraft} ReviewDraft */
/** @typedef {import('./types.ts').ReviewItem} ReviewItem */
/** @typedef {import('./types.ts').ReviewItemDraft} ReviewItemDraft */
/** @typedef {import('./types.ts').Side} Side */
/** @typedef {import('./types.ts').World} World */
/** @typedef {import('./types.ts').Write} Write */
/** @template T @typedef {import('./types.ts').Held<T>} Held */
/** @typedef {Record<string, unknown>} Raw */

class No extends Error {
  /** @param {Refused} why */
  constructor(why) { super(why); this.why = why }
}
/** @param {Refused} why @returns {never} */
const no = why => { throw new No(why) }
/** @param {unknown} ok */
const need = ok => { if (!ok) no('invalid') }

const NAME = 80, NOTE = 2000, SHORT = 40, LINES = 50, MOST = 1e12, CMDS = 20
/** @param {unknown} x @returns {x is Raw} */
const isObject = x => typeof x === 'object' && x !== null && !Array.isArray(x)
/** @param {unknown} x @param {number} max @returns {string} */
const text = (x, max) => (typeof x === 'string' && x.length <= max ? x : no('invalid'))
/** @param {unknown} x @param {number} max @returns {string} */
const words = (x, max) => text(x, max).trim() || no('invalid')
/** @param {unknown} x @returns {string} */
const key = x => (typeof x === 'string' && /^[\w-]{1,80}$/.test(x) ? x : no('invalid'))
/** @param {unknown} x @returns {number} */
const amount = x => (typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= MOST ? x : no('invalid'))
/** @param {unknown} x @returns {Day} */
const day = x => (isDay(x) ? x : no('invalid'))
/** @param {unknown} x @returns {Day | null} */
const dayOrNone = x => (x === null ? null : day(x))
/** @param {unknown} x @returns {boolean} */
const flag = x => (typeof x === 'boolean' ? x : no('invalid'))
/** @param {unknown} x @returns {Raw[]} */
const list = x => {
  need(Array.isArray(x) && x.length <= LINES && x.every(isObject))
  return /** @type {Raw[]} */ (x)
}
/** @template {string} T @param {unknown} x @param {readonly T[]} all @returns {T} */
const oneOf = (x, all) => (all.includes(/** @type {T} */ (x)) ? /** @type {T} */ (x) : no('invalid'))
/** @param {string} x */
const typed = x => amount(parseMoney(x))
/** @param {number} a @param {number} x @param {number} b */
const between = (a, x, b) => x >= Math.min(a, b) && x <= Math.max(a, b)

/** @type {readonly GoalKind[]} */
const KINDS = ['down', 'up', 'steps']
/** @type {readonly GoalState[]} */
const STATES = ['active', 'paused', 'reached', 'dropped']
/** @type {readonly Side[]} */
const SIDES = ['ours', 'mine']
/** @type {readonly import('./types.ts').Decision[]} */
const DECISIONS = ['keep', 'adjust', 'pause', 'drop']
/** @type {readonly import('./types.ts').ActionResult[]} */
const RESULTS = ['done', 'partly', 'not-done']

/** The form, checked. `old` is the goal it changes: what was left as it was is not questioned.
 * @param {unknown} raw @param {Day} today @param {Goal} [old] @returns {GoalDraft} */
function goalDraft(raw, today, old) {
  if (!isObject(raw)) return no('invalid')
  const kind = old?.kind ?? oneOf(raw.kind, KINDS)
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
  const ids = new Set()
  /** @param {unknown} x */
  const fresh = x => { const id = key(x); need(!ids.has(id)); ids.add(id); return id }
  const steps = numbers ? [] : list(raw.steps).map(s => ({ id: fresh(s.id), label: words(s.label, NAME), due: dayOrNone(s.due) }))
  need(numbers || steps.length)
  const milestones = !numbers ? [] : list(raw.milestones).map(m => {
    const mark = { id: fresh(m.id), amount: amount(m.amount), due: dayOrNone(m.due) }
    need(between(start, mark.amount, target) || old?.milestones.some(o => o.id === mark.id && o.amount === mark.amount))
    return mark
  })
  return {
    name: words(raw.name, NAME), side: old ? 'mine' : oneOf(raw.side, SIDES), kind, unit: old?.unit ?? (numbers ? words(raw.unit, SHORT) : ''),
    why: text(raw.why, NOTE).trim(), start, target, startDay, due, steps, milestones
  }
}

/** A review's answers, checked, and only about goals and people of that side.
 * @param {unknown} raw @param {Held<Goal>[]} goals @param {string[]} people @param {string[]} actions @returns {ReviewDraft} */
function reviewDraft(raw, goals, people, actions) {
  if (!isObject(raw) || !isObject(raw.results) || !isObject(raw.items) || !isObject(raw.actions)) return no('invalid')
  /** @template T @param {Raw} from @param {string[]} ids @param {(x: unknown) => T} read @returns {Record<string, T>} */
  const pick = (from, ids, read) => Object.fromEntries(ids.filter(id => Object.hasOwn(from, id)).map(id => [id, read(from[id])]))
  return {
    page: raw.page === null ? null : text(raw.page, NAME),
    results: pick(raw.results, actions, x => oneOf(x, RESULTS)),
    actions: pick(raw.actions, people, x => text(x, NOTE)),
    items: pick(raw.items, goals.map(g => g.id), /** @returns {ReviewItemDraft} */ x => {
      if (!isObject(x) || !Array.isArray(x.ticked) || x.ticked.length > LINES) return no('invalid')
      return {
        basis: text(x.basis, NOTE), value: text(x.value, SHORT), ticked: x.ticked.map(key), helped: text(x.helped, NOTE), hindered: text(x.hindered, NOTE),
        decision: x.decision === null ? null : oneOf(x.decision, DECISIONS), target: text(x.target, SHORT), due: text(x.due, SHORT)
      }
    })
  }
}

/** @typedef {Extract<Command, { review: string }>} OnReview */
/** @param {Command} cmd @returns {cmd is OnReview} */
const onReview = cmd => cmd.do === 'review-draft' || cmd.do === 'review-finish' || cmd.do === 'review-skip'
/** @typedef {GoalEvent extends infer E ? (E extends GoalEvent ? Omit<E, 'id' | 'day' | 'by'> : never) : never} Said */

/** @param {World} world @param {Command} cmd @param {string} me @returns {Write[]} */
function apply(world, cmd, me) {
  const { today } = cmd
  let made = 0
  const newId = () => cmd.id + '-' + ++made
  /** @param {Goal} goal @param {Said[]} events @returns {Goal} */
  const said = (goal, ...events) =>
    ({ ...goal, events: [...goal.events, ...events.map(e => /** @type {GoalEvent} */ ({ id: newId(), day: today, by: me, ...e }))] })
  /** @template {{ cmds: string[] }} T @param {T} doc @returns {T} */
  const took = doc => ({ ...doc, cmds: [...doc.cmds, cmd.id].slice(-CMDS) })
  /** @param {Held<Goal>} g @param {Goal} doc @param {{ shared?: boolean, deleted?: boolean }} [more] @returns {Write[]} */
  const save = (g, doc, more = {}) =>
    [{ kind: 'goal', id: g.id, over: g.rev, shared: g.shared, deleted: false, doc: took(doc), ...more }]

  /** A changed target or date starts a new line from where things stand today.
   * @param {Goal} goal @param {number} target @param {Day | null} due @returns {{ goal: Goal, change: PlanChange | null }} */
  const replan = (goal, target, due) => {
    const plan = currentPlan(goal)
    if (plan.target === target && plan.due === due) return { goal, change: null }
    /** @type {PlanChange} */
    const change = {
      ...(plan.target === target ? {} : { target: [plan.target, target] }), ...(plan.due === due ? {} : { due: [plan.due, due] })
    }
    return { goal: said({ ...goal, plans: [...goal.plans, { day: today, value: currentValue(goal), target, due, by: me }] }, { k: 'plan', ...change }), change }
  }
  /** @param {Goal} goal @param {GoalState} to */
  const toState = (goal, to) => said({
    ...goal, state: to, setback: false,
    plans: to === 'active' ? [...goal.plans, { ...currentPlan(goal), day: today, value: currentValue(goal), by: me }] : goal.plans
  }, { k: 'state', from: goal.state, to })
  /** @param {Goal} goal @param {number} value @param {Day} on @param {string} note */
  const withUpdate = (goal, value, on, note) => withMilestones({
    ...goal, updates: [...goal.updates, { id: newId(), day: on, value, note, by: me, was: null, removed: false }]
  })

  if (onReview(cmd)) return review(cmd)
  if (cmd.do === 'add') {
    const draft = goalDraft(cmd.draft, today), id = key(cmd.goal), shared = draft.side === 'ours'
    if (shared && !world.household) no('not-allowed')
    need(!world.goals.some(g => g.id === id))
    /** @type {Goal} */
    const doc = {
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
      const to = oneOf(cmd.state, STATES)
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

  /** @param {OnReview} cmd @returns {Write[]} */
  function review(cmd) {
    const side = oneOf(cmd.side, SIDES), id = key(cmd.review), due = day(cmd.due)
    const before = world.reviews.find(r => onSide(r, side) && r.due === due)
    if (before?.doc.outcome || reviewDue(world, side, today) !== due) no('changed')
    if (cmd.do !== 'review-skip' && cmd.over !== (before?.rev ?? 0)) no('changed')
    /** @type {Review} */
    const doc = before?.doc ?? { outcome: null, draft: null, items: [], actions: [], notes: [], cmds: [] }
    /** @param {Review} after @returns {Write} */
    const saveReview = after =>
      ({ kind: 'review', id: before?.id ?? id, over: before?.rev ?? 0, shared: side === 'ours', due, doc: took(after) })
    if (cmd.do === 'review-skip') return [saveReview({ ...doc, outcome: 'skipped', draft: null })]

    const goals = reviewedGoals(world, side), last = lastFinished(world, side)
    const people = side === 'ours' ? world.people.map(p => p.id) : [me]
    const draft = reviewDraft(cmd.draft, goals, people, last?.doc.actions.map(a => a.id) ?? [])
    if (cmd.do === 'review-draft') return [saveReview({ ...doc, draft })]

    /** @type {ReviewItem[]} */
    const items = []
    const writes = goals.flatMap(g => {
      const entry = draft.items[g.id], { decision } = entry ?? {}
      if (!entry || !decision || entry.basis !== basisOf(g.doc)) return no('changed')
      const numbers = g.doc.kind !== 'steps'
      const ticked = g.doc.steps.filter(s => !s.done && entry.ticked.includes(s.id))
      let after = said({ ...g.doc, setback: false, steps: g.doc.steps.map(s => (ticked.includes(s) ? { ...s, done: today } : s)) },
        ...ticked.map(/** @returns {Said} */ s => ({ k: 'step', label: s.label, done: true, was: null })))
      // Left empty means it is still the same today, which counts as an update.
      if (numbers) after = withUpdate(after, entry.value.trim() ? typed(entry.value) : currentValue(g.doc), today, '')
      // Noted before the plan changes: a new line would read as on track.
      const stood = { progress: progressOf(after), status: statusOf(after, today) }
      /** @type {PlanChange | null} */
      let change = null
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

/** What to save for a command, or why it cannot be done. One that was already taken saves nothing.
 * @param {World} world @param {Command} cmd @param {{ me: string, now: number }} who @returns {Outcome} */
export function runCommand(world, cmd, { me, now }) {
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
