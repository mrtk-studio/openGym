import { describe, expect, it } from 'vitest'
import { runCommand } from './commands.js'
import { basisOf, currentPlan, currentValue, reviewDue, statusOf } from './rules.js'
import type { Command, Goal, GoalDraft, ReviewDraft, ReviewItemDraft, World, Write } from './types.ts'

const ANN = 'ann', BO = 'bo'
const TODAY = '2027-04-25'
const noon = (day: string) => Date.parse(day + 'T12:00:00Z')
let n = 0
type Bare = Command extends infer C ? C extends Command ? Omit<C, 'id' | 'today'> & Partial<Pick<Command, 'id' | 'today'>> : never : never
const cmd = (c: Bare): Command => ({ id: 'cmd-' + ++n, today: TODAY, ...c }) as Command

const draft = (more: Partial<GoalDraft> = {}): GoalDraft => ({
  name: 'Car', side: 'ours', kind: 'down', unit: '$', why: '', start: 12000, target: 0, startDay: '2027-01-01', due: '2027-12-31', steps: [], milestones: [], ...more
})
const empty: World = { household: true, people: [{ id: ANN, name: 'Ann' }, { id: BO, name: 'Bo' }], goals: [], reviews: [] }

/** What storage does with the writes: everything, a revision further. */
function store(world: World, writes: Write[]): World {
  const next = structuredClone(world)
  for (const w of writes) {
    if (w.kind === 'goal') {
      const row = { id: w.id, shared: w.shared, rev: w.over + 1, deleted: w.deleted ? TODAY : null, doc: w.doc }
      next.goals = w.over ? next.goals.map(g => (g.id === w.id ? row : g)) : [...next.goals, row]
    } else {
      const row = { id: w.id, shared: w.shared, rev: w.over + 1, due: w.due, doc: w.doc }
      next.reviews = w.over ? next.reviews.map(r => (r.id === w.id ? row : r)) : [...next.reviews, row]
    }
  }
  return next
}
const tryIt = (world: World, c: Bare, me = ANN) => { const k = cmd(c); return runCommand(world, k, { me, now: noon(k.today) }) }
function run(world: World, c: Bare, me = ANN): World {
  const r = tryIt(world, c, me)
  if (!r.ok) throw new Error('refused: ' + r.why)
  return store(world, r.writes)
}
const why = (world: World, c: Bare, me = ANN) => { const r = tryIt(world, c, me); return r.ok ? 'ok' : r.why }
const doc = (world: World, id: string): Goal => world.goals.find(g => g.id === id)!.doc
const update = (goal: string, value: number, day = TODAY): Bare => ({ do: 'update', goal, value, day, note: '' })

const start = [
  { do: 'add', goal: 'car', draft: draft({ milestones: [{ id: 'm1', amount: 10000, due: null }, { id: 'm2', amount: 6000, due: '2027-06-30' }] }) },
  { do: 'add', goal: 'fund', draft: draft({ name: 'Fund', kind: 'up', start: 0, target: 10000 }) },
  { do: 'add', goal: 'course', draft: draft({ name: 'Course', side: 'mine', kind: 'steps', start: 0, target: 0, due: null, steps: [{ id: 's1', label: 'One', due: null }, { id: 's2', label: 'Two', due: null }] }) },
  update('car', 8900, '2027-03-28'), update('fund', 1700, '2027-03-28')
].reduce<World>((w, c) => run(w, c as Bare), empty)

describe('any command', () => {
  it('counts once, however often it is sent', () => {
    const c = { ...update('car', 8000), id: 'same' } as Bare
    const once = run(start, c)
    expect(tryIt(once, c)).toEqual({ ok: true, writes: [] })
    const add = { do: 'add', goal: 'new', draft: draft(), id: 'same-add' } as Bare
    expect(tryIt(run(start, add), add)).toEqual({ ok: true, writes: [] })
  })
  it('is by the person who is signed in, whatever it says', () => {
    const after = run(start, { ...update('car', 8000), by: BO } as never)
    expect(doc(after, 'car').updates.at(-1)?.by).toBe(ANN)
    expect(doc(run(start, update('car', 8000), BO), 'car').updates.at(-1)?.by).toBe(BO)
  })
  it('carries the day of the person, at most one off', () => {
    const at = (today: string) => runCommand(start, cmd({ ...update('car', 8000, '2027-04-20'), today } as Bare), { me: ANN, now: noon('2027-04-25') })
    expect([at('2027-04-24').ok, at('2027-04-26').ok]).toEqual([true, true])
    expect([at('2027-04-23'), at('2027-04-27'), at('soon'), at('2027-02-31')]).toEqual(Array(4).fill({ ok: false, why: 'invalid' }))
  })
  it('takes no nonsense', () => {
    const bad: Bare[] = [
      update('car', NaN), update('car', -1), update('car', 1e13), update('car', '5' as never), update('car', 5, '2027-04-26'), update('car', 5, '2026-12-31'),
      { do: 'update', goal: 'car', value: 5, day: TODAY, note: 'x'.repeat(2001) }, { do: 'update', goal: 'course', value: 5, day: TODAY, note: '' },
      { do: 'add', goal: 'x', draft: draft({ name: ' ' }) }, { do: 'add', goal: 'x', draft: draft({ name: 'x'.repeat(81) }) },
      { do: 'add', goal: 'x', draft: draft({ target: 12000 }) }, { do: 'add', goal: 'x', draft: draft({ kind: 'up', start: 5, target: 4 }) },
      { do: 'add', goal: 'x', draft: draft({ due: '2027-04-25' }) }, { do: 'add', goal: 'x', draft: draft({ startDay: '2027-04-26' }) },
      { do: 'add', goal: 'x', draft: draft({ kind: 'steps', steps: [] }) }, { do: 'add', goal: 'x', draft: draft({ kind: 'other' as never }) },
      { do: 'add', goal: 'x', draft: draft({ milestones: Array.from({ length: 51 }, (_, i) => ({ id: 'm' + i, amount: 100, due: null })) }) },
      { do: 'add', goal: 'x', draft: draft({ milestones: [{ id: 'm', amount: 15000, due: null }] }) },
      { do: 'add', goal: 'x', draft: null as never }, { do: 'state', goal: 'car', state: 'gone' as never }, { do: 'nothing' } as never
    ]
    expect(bad.map(c => why(start, c))).toEqual(bad.map(() => 'invalid'))
  })
  it('keeps only what it knows', () => {
    const after = run(start, { do: 'add', goal: 'x', draft: { ...draft(), extra: 'x', steps: [{ id: 's', label: 'L', due: null }] } as never })
    expect(doc(after, 'x')).not.toHaveProperty('extra')
    expect(doc(after, 'x').steps).toEqual([])
  })
  it('says the same of a goal it cannot find, whatever is asked', () => {
    expect(why(start, update('nope', 1))).toBe('missing')
    expect(why(start, { do: 'delete', goal: 'nope' })).toBe('missing')
  })
})

describe('honest history', () => {
  it('keeps the original when a date or a target moves', () => {
    const rev = start.goals.find(g => g.id === 'car')!.rev
    const after = doc(run(start, { do: 'edit', goal: 'car', over: rev, draft: draft({ due: '2028-03-31', target: 500 }) }), 'car')
    expect(after.plans[0]).toMatchObject({ due: '2027-12-31', target: 0 })
    expect(currentPlan(after)).toMatchObject({ day: TODAY, value: 8900, target: 500, due: '2028-03-31' })
    expect(after.events.at(-1)).toMatchObject({ k: 'plan', target: [0, 500], due: ['2027-12-31', '2028-03-31'], by: ANN })
  })
  it('refuses an edit of a goal that changed since it was opened, and never an update', () => {
    const { rev } = start.goals.find(g => g.id === 'car')!
    const moved = run(start, update('car', 8000), BO)
    expect(why(moved, { do: 'edit', goal: 'car', over: rev, draft: draft() })).toBe('changed')
    expect(doc(run(moved, update('car', 7900)), 'car').updates.map(u => u.value)).toEqual([8900, 8000, 7900])
  })
  it('lets a name change while the balance is above its start or the date has passed', () => {
    const high = run(start, update('car', 13000)), { rev } = high.goals.find(g => g.id === 'car')!
    expect(doc(run(high, { do: 'edit', goal: 'car', over: rev, draft: draft({ name: 'Van' }) }), 'car').name).toBe('Van')
    const late = { ...cmd({ do: 'edit', goal: 'car', over: rev, draft: draft({ name: 'Van' }) }), today: '2028-02-01' }
    expect(runCommand(high, late, { me: ANN, now: noon('2028-02-01') }).ok).toBe(true)
  })
  it('asks after a value that went the wrong way, until it is answered', () => {
    const worse = run(start, update('car', 9300))
    expect(doc(worse, 'car').setback).toBe(true)
    expect(doc(run(worse, { do: 'keep-plan', goal: 'car' }), 'car').setback).toBe(false)
    expect(doc(run(worse, update('fund', 1800)), 'car').setback).toBe(true)
    expect(doc(run(start, update('car', 10800, '2027-02-10')), 'car').setback).toBe(false)
  })
  it('says every correction and removal, with the first value kept', () => {
    const id = doc(start, 'car').updates[0]!.id
    const twice = run(run(start, { do: 'correct', goal: 'car', update: id, value: 8800 }), { do: 'correct', goal: 'car', update: id, value: 8700 }, BO)
    expect(doc(twice, 'car').updates[0]).toMatchObject({ value: 8700, was: 8900, by: ANN })
    expect(doc(twice, 'car').events).toMatchObject([{ k: 'correct', of: '2027-03-28', value: [8900, 8800], by: ANN }, { k: 'correct', value: [8800, 8700], by: BO }])
    const gone = doc(run(start, { do: 'remove-update', goal: 'car', update: id }), 'car')
    expect(gone.updates[0]).toMatchObject({ removed: true, value: 8900 })
    expect(gone.events).toMatchObject([{ k: 'remove', of: '2027-03-28', value: 8900 }])
    expect(currentValue(gone)).toBe(12000)
  })
  it('notes a step ticked and unticked, once', () => {
    const on = run(start, { do: 'step', goal: 'course', step: 's1', done: true })
    expect(tryIt(on, { do: 'step', goal: 'course', step: 's1', done: true })).toEqual({ ok: true, writes: [] })
    const off = doc(run(on, { do: 'step', goal: 'course', step: 's1', done: false }), 'course')
    expect(off.steps[0]!.done).toBeNull()
    expect(off.events).toMatchObject([{ k: 'step', label: 'One', done: true, was: null }, { k: 'step', done: false, was: TODAY }])
  })
  it('starts a new line when a goal is resumed', () => {
    const paused = run(start, { do: 'state', goal: 'car', state: 'paused' })
    const back = doc(run(paused, { do: 'state', goal: 'car', state: 'active' }), 'car')
    expect(back.plans).toHaveLength(2)
    expect(statusOf(back, TODAY)).toEqual({ k: 'on-track' })
    expect(back.events).toMatchObject([{ k: 'state', from: 'active', to: 'paused' }, { k: 'state', from: 'paused', to: 'active' }])
  })
  it('takes no update on a closed goal', () => {
    expect(why(run(start, { do: 'state', goal: 'car', state: 'dropped' }), update('car', 1))).toBe('not-allowed')
  })
})

describe('shared and private', () => {
  it('needs a household to share', () => {
    const alone = { ...start, household: false }
    expect(why(alone, { do: 'add', goal: 'x', draft: draft() })).toBe('not-allowed')
    expect(why(alone, { do: 'share', goal: 'course' })).toBe('not-allowed')
  })
  it('shares a private goal once, and off its owner’s own Today switch', () => {
    const shown = run(start, { do: 'on-today', goal: 'course', on: true })
    const shared = run(shown, { do: 'share', goal: 'course' })
    expect(shared.goals.find(g => g.id === 'course')).toMatchObject({ shared: true, doc: { onToday: false, events: [{ k: 'share', by: ANN }] } })
    expect(why(shared, { do: 'share', goal: 'course' })).toBe('not-allowed')
    expect(why(shared, { do: 'on-today', goal: 'course', on: true })).toBe('not-allowed')
  })
  it('deletes a shared goal only before its first finished review, a private one always', () => {
    const gone = run(start, { do: 'delete', goal: 'car' })
    expect(why(gone, update('car', 1))).toBe('missing')
    expect(run(gone, { do: 'restore', goal: 'car' }).goals.find(g => g.id === 'car')?.deleted).toBeNull()
    const reviewed = (id: string, shared: boolean): World => ({ ...start, reviews: [{ id: 'r', shared, rev: 1, due: '2027-03-28', doc: { outcome: 'finished', draft: null, actions: [], notes: [], cmds: [], items: [{ goalId: id } as never] } }] })
    expect(why(reviewed('car', true), { do: 'delete', goal: 'car' })).toBe('not-allowed')
    expect(why(reviewed('course', false), { do: 'delete', goal: 'course' })).toBe('ok')
  })
})

describe('the monthly review', () => {
  const item = (world: World, id: string, more: Partial<ReviewItemDraft> = {}): ReviewItemDraft => ({
    basis: basisOf(doc(world, id)), value: '', ticked: [], helped: '', hindered: '', decision: 'keep', target: '', due: '', ...more
  })
  const answers = (world: World, more: Partial<ReviewDraft> = {}): ReviewDraft => ({
    page: 'summary', results: {}, items: { car: item(world, 'car'), fund: item(world, 'fund') }, actions: {}, ...more
  })
  const finish = (world: World, d: ReviewDraft, more: object = {}): Bare => ({ do: 'review-finish', review: 'r1', side: 'ours', due: TODAY, over: world.reviews.find(r => r.shared && r.due === TODAY)?.rev ?? 0, draft: d, ...more })

  it('applies every answer and records how each goal stood', () => {
    const w = run(start, finish(start, answers(start, {
      items: { car: item(start, 'car', { value: '7,900', helped: ' Overtime ' }), fund: item(start, 'fund', { decision: 'adjust', target: '8000', due: '2027-12-31' }) },
      actions: { [ANN]: 'Sell the skis', [BO]: ' ', other: 'x' }
    })))
    expect(currentValue(doc(w, 'car'))).toBe(7900)
    const r = w.reviews[0]!
    expect(r).toMatchObject({ shared: true, due: TODAY, doc: { outcome: 'finished', draft: null } })
    expect(r.doc.items).toMatchObject([
      { goalId: 'car', name: 'Car', unit: '$', progress: { left: 7900 }, status: { k: 'on-track' }, helped: 'Overtime', decision: 'keep', change: null },
      { goalId: 'fund', progress: { left: 8300 }, status: { k: 'behind' }, decision: 'adjust', change: { target: [10000, 8000] } }
    ])
    expect(r.doc.actions).toMatchObject([{ by: ANN, text: 'Sell the skis', result: null }])
    expect(reviewDue(w, 'ours', TODAY)).toBeNull()
    expect(reviewDue(w, 'mine', TODAY)).toBe(TODAY)
  })
  it('keeps January as it was after a later correction', () => {
    const w = run(start, finish(start, answers(start)))
    const id = doc(w, 'car').updates.at(-1)!.id
    expect(run(w, { do: 'correct', goal: 'car', update: id, value: 5000 }).reviews[0]!.doc.items[0]!.progress).toEqual({ left: 8900 })
  })
  it('takes an empty number as still the same today', () => {
    const w = run(start, finish(start, answers(start)))
    expect(doc(w, 'car').updates.at(-1)).toMatchObject({ value: 8900, day: TODAY })
    expect(w.reviews[0]!.doc.items[0]!.status).toMatchObject({ k: 'behind' })
  })
  it('pauses, drops and ticks steps', () => {
    const w = run(start, finish(start, answers(start, { items: { car: item(start, 'car', { decision: 'pause' }), fund: item(start, 'fund', { decision: 'drop' }) } })))
    expect([doc(w, 'car').state, doc(w, 'fund').state]).toEqual(['paused', 'dropped'])
    const own = run(start, { do: 'review-finish', review: 'r2', side: 'mine', due: TODAY, over: 0, draft: { page: null, results: {}, actions: {}, items: { course: item(start, 'course', { ticked: ['s1'] }) } } })
    expect(doc(own, 'course').steps[0]!.done).toBe(TODAY)
    expect(own.reviews[0]!.shared).toBe(false)
  })
  it('answers an open setback', () => {
    const worse = run(start, update('car', 9300))
    expect(doc(run(worse, finish(worse, answers(worse))), 'car').setback).toBe(false)
  })
  it('is refused while a goal has no decision, or changed since it was answered', () => {
    expect(why(start, finish(start, answers(start, { items: { car: item(start, 'car') } })))).toBe('changed')
    expect(why(start, finish(start, answers(start, { items: { car: item(start, 'car'), fund: item(start, 'fund', { decision: null }) } })))).toBe('changed')
    const old = answers(start), moved = run(start, update('car', 7000), BO)
    expect(why(moved, finish(moved, old))).toBe('changed')
  })
  it('refuses a number or a plan that makes no sense', () => {
    const bad = (more: Partial<ReviewItemDraft>) => why(start, finish(start, answers(start, { items: { car: item(start, 'car', more), fund: item(start, 'fund') } })))
    expect([bad({ value: 'abc' }), bad({ decision: 'adjust', target: '9000', due: '' }), bad({ decision: 'adjust', target: '0', due: TODAY })]).toEqual(['invalid', 'invalid', 'invalid'])
  })
  it('is kept halfway for the other person, and over once one of them finishes', () => {
    const half = run(start, { do: 'review-draft', review: 'r1', side: 'ours', due: TODAY, over: 0, draft: answers(start) })
    expect(half.reviews[0]!.doc).toMatchObject({ outcome: null, draft: { page: 'summary' } })
    expect(why(half, { do: 'review-draft', review: 'r9', side: 'ours', due: TODAY, over: 0, draft: answers(start) }, BO)).toBe('changed')
    const done = run(half, finish(half, answers(half)), BO)
    expect(done.reviews).toHaveLength(1)
    expect(why(done, finish(half, answers(half)))).toBe('changed')
    expect(why(done, finish(done, answers(done)))).toBe('changed')
    expect(why(done, { do: 'review-skip', review: 'r1', side: 'ours', due: TODAY, over: 0 })).toBe('changed')
  })
  it('notes how last month’s actions went, on last month’s review', () => {
    const w: World = { ...start, reviews: [{ id: 'r0', shared: true, rev: 3, due: '2027-03-28', doc: { outcome: 'finished', draft: null, items: [], notes: [], cmds: [], actions: [{ id: 'a1', by: ANN, text: 'Call', result: null }] } }] }
    const after = run(w, finish(w, answers(w, { results: { a1: 'done', zz: 'done' } })))
    expect(after.reviews.find(r => r.id === 'r0')!.doc.actions).toEqual([{ id: 'a1', by: ANN, text: 'Call', result: 'done' }])
  })
  it('can be skipped, and only when it is due', () => {
    expect(run(start, { do: 'review-skip', review: 'r1', side: 'ours', due: TODAY, over: 0 }).reviews[0]!.doc.outcome).toBe('skipped')
    expect(why(start, { do: 'review-skip', review: 'r1', side: 'ours', due: '2027-03-28', over: 0 })).toBe('changed')
  })
})
