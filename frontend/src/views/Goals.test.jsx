// @vitest-environment happy-dom
// Goals as two people use them: the screens on the real store, against the rules the server runs.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { runCommand } from '../lib/goals/commands.js'

const srv = vi.hoisted(() => ({ who: 'ann', down: false, home: true, goals: [], reviews: [], sent: [], before: null }))
const seen = () => {
  const mine = x => x.shared || x.owner === srv.who
  return structuredClone({ household: srv.home, people: srv.home ? [{ id: 'ann', name: 'Ann' }, { id: 'bo', name: 'Bo' }] : [{ id: 'ann', name: 'Ann' }], goals: srv.goals.filter(mine), reviews: srv.reviews.filter(mine) })
}
const run = (cmd, who = srv.who) => {
  const was = srv.who; srv.who = who
  const r = runCommand(seen(), cmd, { me: who, now: Date.now() })
  if (r.ok) for (const w of r.writes) {
    const list = w.kind === 'goal' ? 'goals' : 'reviews'
    const row = { id: w.id, shared: w.shared, owner: w.shared ? null : who, rev: w.over + 1, deleted: w.deleted ? cmd.today : null, due: w.due, doc: w.doc }
    srv[list] = w.over ? srv[list].map(x => (x.id === w.id ? row : x)) : [...srv[list], row]
  }
  srv.who = was
  return r
}
vi.mock('../lib/api.js', async original => ({ ...(await original()), api: async (path, opts = {}) => {
  if (path !== '/api/goals') return {}
  if (srv.down) throw new Error('offline')
  if (opts.method !== 'POST') return { me: srv.who, ...seen() }
  const cmd = JSON.parse(opts.body); srv.sent.push(cmd)
  srv.before?.(cmd)
  const r = run(cmd)
  if (srv.lost) throw new Error('offline')
  if (!r.ok) throw Object.assign(new Error(r.why), { status: { missing: 404, changed: 409, 'not-allowed': 403, invalid: 400 }[r.why], data: { code: r.why, me: srv.who, ...seen() } })
  return { me: srv.who, ...seen() }
} }))
const nav = vi.fn()
vi.mock('react-router-dom', () => ({ useNavigate: () => nav }))
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import GoalsCard from '../components/goals/GoalsCard.jsx'
import Goals from './Goals.jsx'
import { goals } from '../lib/goals/live.ts'
import { setHostedBuild } from '../lib/modules.js'
import { cardState } from '../lib/page-layout.js'
import { setLang } from '../lib/i18n.js'

const TODAY = '2027-04-25', MAR = '2027-03-28'
let n = 0
const ready = (cmd, who = 'ann', today = TODAY) => { const r = run({ id: 'c' + ++n, today, ...cmd }, who); if (!r.ok) throw new Error(r.why) }
const draft = more => ({ name: 'Car loan', side: 'ours', kind: 'down', unit: '$', why: '', start: 12000, target: 0, startDay: '2027-01-01', due: '2027-12-31', steps: [], milestones: [], ...more })
const doc = id => srv.goals.find(g => g.id === id)?.doc
function inUse() {
  ready({ do: 'add', goal: 'car', draft: draft({ milestones: [{ id: 'm1', amount: 10000, due: null }] }) })
  ready({ do: 'add', goal: 'fund', draft: draft({ name: 'Emergency fund', kind: 'up', start: 0, target: 10000, due: '2027-11-30' }) })
  ready({ do: 'add', goal: 'course', draft: draft({ name: 'Night course', side: 'mine', kind: 'steps', start: 0, due: null, steps: [{ id: 's1', label: 'Module 1', due: null }] }) })
  for (const [goal, value] of [['car', 8900], ['fund', 3000]]) srv.goals.find(g => g.id === goal).doc.updates.push({ id: 'u-' + goal, day: MAR, value, note: '', by: 'bo', was: null, removed: false })
}

function App({ children }) {
  const sheets = useUI(s => s.sheets)
  return <>{children}{sheets.map(s => <div key={s.id} className="sheet">{s.render(() => useUI.getState().closeSheet(s.id))}</div>)}</>
}
let host, root
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 0)) })
const mount = async el => { await act(async () => { root.render(<App>{el}</App>) }); await settle() }
const top = () => [...host.querySelectorAll('.sheet')].at(-1) || host
const text = (where = top()) => where.textContent.replace(/[\u00a0\u202f]/g, ' ')
const buttons = where => [...where.querySelectorAll('button')]
const named = b => (b.getAttribute('aria-label') || b.textContent).trim()
const btn = (label, where = top()) => buttons(where).find(b => named(b) === label) || buttons(where).find(b => named(b).startsWith(label))
let taps = 0
const tap = async (label, where) => { const b = btn(label, where); expect(b, label).toBeTruthy(); expect(b.disabled, label + ' is disabled').toBe(false); taps++; await act(async () => { b.click() }); await settle() }
const input = label => [...top().querySelectorAll('input,textarea')].find(i => top().querySelector(`label[for="${i.id}"]`)?.textContent === label)
const type = async (label, value) => {
  const el = input(label); expect(el, label).toBeTruthy()
  await act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })) })
}
const submit = async () => { taps++; await act(async () => { top().querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) }); await settle() }
/** The phone in someone's hands. */
const as = async who => { await act(async () => { useUI.getState().closeAll() }); await settle(); srv.who = who; await act(async () => { useStore.setState({ user: { id: who, name: who } }) }) }

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 3, 25, 12) })
  setHostedBuild(true); localStorage.clear(); nav.mockClear(); taps = 0
  Object.assign(srv, { who: 'ann', down: false, home: true, goals: [], reviews: [], sent: [], before: null, lost: false })
  useStore.setState(s => ({ user: null, S: { ...s.S, layout: undefined, modules: undefined } }))
  useStore.setState({ user: { id: 'ann', name: 'Ann' } })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => { useUI.getState().closeAll() }); await settle(); await act(async () => { root.unmount() }); host.remove(); await setLang('en'); vi.useRealTimers() })

describe('on Today', () => {
  it('updates a goal in three taps and a number', async () => {
    inUse(); await mount(<GoalsCard />)
    expect(text()).toMatch(/Emergency fund\$7,000 to go.*Car loan\$8,900 left/)
    expect(text()).not.toContain('Night course')
    await tap('Car loan'); await tap('Update'); await type('New balance', '8 200'); await submit()
    expect(taps).toBeLessThanOrEqual(4)
    expect(doc('car').updates.at(-1)).toMatchObject({ value: 8200, day: TODAY, by: 'ann' })
    expect(text()).toContain('$8,200 left')
  })
  it('offers a first goal, and can be put away', async () => {
    await mount(<GoalsCard />); expect(text()).toContain('Set a goal')
    await tap('Hide goals from Today'); expect(cardState(useStore.getState().S, 'home', 'goals')).toBe('hidden')
  })
  it('gives nothing away: hidden private goals look the same as none', async () => {
    ready({ do: 'add', goal: 'x', draft: draft({ name: 'Secret', side: 'mine' }) })
    await mount(<GoalsCard />); expect(text()).toBe('Goals')
    srv.goals = []; await act(() => goals.look(true)); goals.opened(); await settle(); expect(text()).toBe('Goals')
  })
  it('starts the review that is due', async () => {
    inUse(); await mount(<GoalsCard />); expect(text()).toContain('Monthly review is due')
    await tap('Start the review'); expect(text()).toContain('April review')
  })
})

describe('the screen', () => {
  it('keeps shared and private apart, for each person', async () => {
    inUse(); await mount(<Goals />)
    expect(text()).toMatch(/Ours.*Emergency fund.*Just me.*Only you see these.*Night course/)
    await as('bo'); await act(() => goals.look(true))
    expect(text()).toContain('Emergency fund'); expect(text()).not.toMatch(/Night course|Just me/)
  })
  it('says when the copy is from without a connection', async () => {
    inUse(); await mount(<Goals />); srv.down = true; await act(() => goals.look(true))
    expect(text()).toMatch(/No connection\. This copy is from \d\d:\d\d/); expect(text()).toContain('Car loan')
  })
  it('explains itself while there is nothing, and when it cannot load', async () => {
    srv.down = true; await mount(<Goals />); expect(text()).toContain('Goals could not be loaded')
    srv.down = false; await tap('Try again'); expect(text()).toContain('What do you want to reach?')
  })
  it('opens a closed goal with its history, without reopening it', async () => {
    inUse(); ready({ do: 'state', goal: 'car', state: 'dropped' }); await mount(<Goals />)
    await tap('Finished and dropped'); await tap('Car loan'); expect(text()).toContain('Dropped'); expect(btn('Update')).toBeUndefined()
    await tap('Back'); await tap('Reopen Car loan'); expect(doc('car').state).toBe('active')
  })
})

describe('adding a goal', () => {
  const fill = async () => { await type('Goal', 'Trip'); await tap('Build up'); await type('Target amount', '3,000') }
  it('asks whose it is before anything can be saved', async () => {
    await mount(<Goals />); await tap('Add a goal'); await fill()
    expect(btn('Add goal').disabled).toBe(true)
    await tap('Just me'); expect(text()).toContain('Whoever manages the database could still look')
    await submit()
    expect(srv.goals[0]).toMatchObject({ shared: false, owner: 'ann', doc: { name: 'Trip', kind: 'up', unit: '$', plans: [{ value: 0, target: 3000, due: null }] } })
  })
  it('offers only "Just me" to someone without a household', async () => {
    srv.home = false; await mount(<Goals />); await tap('Add a goal'); expect(btn('Ours')).toBeUndefined()
    await fill(); await submit(); expect(srv.goals[0].shared).toBe(false)
  })
  it('asks once before a sixth goal, and never blocks it', async () => {
    for (let i = 0; i < 5; i++) ready({ do: 'add', goal: 'g' + i, draft: draft({ name: 'Goal ' + i }) })
    await mount(<Goals />); await tap('Add'); await fill(); await tap('Ours'); await submit()
    expect(text()).toContain('You already have five'); await submit(); expect(srv.goals).toHaveLength(6)
  })
  it('does not take a wrong target, a day to come or a milestone outside', async () => {
    await mount(<Goals />); await tap('Add a goal'); await tap('Ours'); await type('Goal', 'Loan'); await tap('Pay down')
    await type('Balance at the start', '500'); await type('Target amount', '600'); expect(text()).toContain('lower than the start')
    await type('Target amount', ''); await tap('Add a milestone'); await type('Milestone 1', '900'); expect(text()).toContain('between the start and the target')
    await type('Milestone 1', '250'); expect(btn('Add goal').disabled).toBe(false)
    await type('Start date', '2027-04-26'); expect(btn('Add goal').disabled).toBe(true)
  })
})

describe('changing a goal', () => {
  it('keeps what was typed when there is no connection, and saves it once', async () => {
    inUse(); await mount(<Goals />); await tap('Car loan'); await tap('Update'); await type('New balance', '8200'); await type('Note (optional)', 'Bonus')
    srv.down = true; await submit()
    expect(text()).toContain('What you entered is still here'); expect(input('Note (optional)').value).toBe('Bonus')
    srv.down = false; await submit(); expect(doc('car').updates.filter(u => u.value === 8200)).toHaveLength(1)
  })
  it('says so when the first try was saved after all, instead of saving it twice', async () => {
    inUse(); await mount(<Goals />); await tap('Car loan'); await tap('Update'); await type('New balance', '8200')
    srv.lost = true; await submit(); srv.lost = false; await type('Note (optional)', 'Bonus'); await submit()
    expect(doc('car').updates.filter(u => u.value === 8200)).toHaveLength(1); expect(useUI.getState().toastMsg).toContain('first try was saved'); expect(text()).toContain('$8,200 left')
  })
  it('shows the current plan beside what was typed when somebody changed it meanwhile', async () => {
    inUse(); await mount(<Goals />); await tap('Car loan'); await tap('Edit'); await type('Target amount', '500')
    ready({ do: 'edit', goal: 'car', over: srv.goals[0].rev, draft: draft({ target: 1000, milestones: [{ id: 'm1', amount: 10000, due: null }] }) }, 'bo')
    await submit()
    expect(text()).toMatch(/changed while you were editing.*Target amount: \$1,000/); expect(input('Target amount').value).toBe('500')
    expect(doc('car').plans.at(-1).target).toBe(1000)
    await tap('Save mine'); expect(doc('car').plans.at(-1).target).toBe(500)
  })
  it('does not bother anyone when only a number was added meanwhile', async () => {
    inUse(); await mount(<Goals />); await tap('Car loan'); await tap('Edit'); await type('Goal', 'Van loan')
    ready({ do: 'update', goal: 'car', value: 8000, day: TODAY, note: '' }, 'bo')
    await submit(); expect(doc('car')).toMatchObject({ name: 'Van loan' }); expect(doc('car').updates).toHaveLength(2)
  })
  it('answers a setback with a question', async () => {
    inUse(); await mount(<Goals />); await tap('Car loan'); await tap('Update'); await type('New balance', '9500'); await submit()
    expect(text()).toContain('It moved the other way this time'); await tap('Keep it'); expect(text()).not.toContain('moved the other way'); expect(doc('car').setback).toBe(false)
  })
  it('warns before sharing', async () => {
    inUse(); await mount(<Goals />); await tap('Night course'); await tap('Share it')
    expect(text()).toContain('cannot be made private again'); expect(srv.goals[2].shared).toBe(false)
    await tap('Share'); expect(srv.goals[2].shared).toBe(true)
  })
  it('says what deleting a reviewed private goal takes with it', async () => {
    inUse(); srv.reviews.push({ id: 'r', shared: false, owner: 'ann', rev: 1, due: MAR, doc: { outcome: 'finished', draft: null, items: [{ goalId: 'course' }], actions: [], notes: [], cmds: [] } })
    await mount(<Goals />); await tap('Night course'); await tap('Delete'); expect(text()).toContain('from your past reviews too')
    await tap('Delete'); expect(srv.goals[2].deleted).toBe(TODAY); await tap('Finished and dropped'); await tap('Restore Night course'); expect(srv.goals[2].deleted).toBeNull()
  })
  it('corrects an update, and the history says so', async () => {
    inUse(); await mount(<Goals />); await tap('Car loan'); await tap('Change $8,900'); await type('Correct value', '8800'); await submit()
    expect(text()).toContain('Corrected, was $8,900'); expect(text()).toContain('28 March · Bo')
  })
  it('says when the goal is gone', async () => {
    inUse(); await mount(<Goals />); await tap('Car loan'); ready({ do: 'delete', goal: 'car' }, 'bo'); await act(() => goals.look(true))
    expect(text()).toContain('This goal is no longer here')
  })
})

describe('the review', () => {
  const decide = async (what = 'Keep') => { await tap(what); await tap('Continue') }
  it('runs to the end and shows as finished', async () => {
    inUse(); await mount(<Goals />); await tap('Start shared review')
    expect(text()).toContain('Emergency fund'); expect(btn('Continue').disabled).toBe(true)
    await type('Total today', '4000'); await type('What helped? (optional)', 'Overtime'); await decide()
    await decide(); await type('You', 'Call the bank'); await tap('Continue')
    expect(text()).toMatch(/Emergency fundNow \$4,000 · Keep as is.*Car loanStill \$8,900/)
    await tap('Finish')
    expect(srv.reviews[0].doc).toMatchObject({ outcome: 'finished', actions: [{ by: 'ann', text: 'Call the bank' }] })
    expect(srv.reviews[0].doc.items.find(i => i.goalId === 'fund')).toMatchObject({ helped: 'Overtime', progress: { left: 6000 } })
    expect(host.querySelectorAll('.sheet')).toHaveLength(0); expect(btn('Start shared review')).toBeUndefined()
  })
  it('is picked up by the other person where it was left', async () => {
    inUse(); await mount(<Goals />); await tap('Start shared review'); await type('Total today', '4000'); await decide()
    await as('bo'); await act(() => goals.look(true)); await tap('Start shared review')
    expect(text()).toContain('Car loan'); await tap('Previous'); expect(input('Total today').value).toBe('4000')
  })
  it('keeps what both typed at once', async () => {
    inUse(); await mount(<Goals />); await tap('Start shared review'); await decide()
    const theirs = srv.reviews[0], d = theirs.doc.draft
    ready({ do: 'review-draft', review: theirs.id, side: 'ours', due: TODAY, over: theirs.rev, draft: { ...d, actions: { bo: 'Sell the skis' } } }, 'bo')
    await type('What got in the way? (optional)', 'Repairs'); await decide()
    expect(srv.reviews[0].doc.draft).toMatchObject({ actions: { bo: 'Sell the skis' }, items: { car: { hindered: 'Repairs', decision: 'keep' }, fund: { decision: 'keep' } } })
  })
  it('asks again about a goal that changed, and does not skip one that was added', async () => {
    inUse(); await mount(<Goals />); await tap('Start shared review'); await decide(); await decide(); await tap('Continue'); expect(text()).toContain('Before you finish')
    ready({ do: 'update', goal: 'car', value: 8000, day: TODAY, note: '' }, 'bo'); await tap('Finish')
    expect(srv.reviews[0].doc.outcome).toBeNull(); expect(text()).toMatch(/Car loan.*changed since you answered/)
    await decide(); ready({ do: 'add', goal: 'trip', draft: draft({ name: 'Trip', due: '2027-06-01' }) }, 'bo'); await act(() => goals.look(true))
    expect(text()).toContain('Trip')
  })
  it('says so when the other person finished it first', async () => {
    inUse(); await mount(<Goals />); await tap('Start shared review'); await decide()
    ready({ do: 'review-skip', review: 'x', side: 'ours', due: TODAY, over: srv.reviews[0].rev }, 'bo'); await decide()
    expect(text()).toContain('This review is already done')
  })
  it('says when a page is not saved, and keeps what was typed for the next opening', async () => {
    inUse(); await mount(<Goals />); await tap('Start shared review'); srv.down = true
    await type('Total today', '4000'); await type('What helped? (optional)', 'Overtime'); await decide()
    expect(text()).toContain('Not saved, the server did not answer')
    await act(async () => { useUI.getState().closeAll() }); await settle(); expect(useUI.getState().toastMsg).toMatch(/not saved yet/)
    srv.down = false; await tap('Start shared review'); await tap('Previous'); expect(input('What helped? (optional)').value).toBe('Overtime')
    await tap('Continue'); expect(srv.reviews[0].doc.draft.items.fund).toMatchObject({ value: '4000', helped: 'Overtime' }); expect(text()).not.toContain('Not saved')
  })
  it('never carries unsaved answers to the next account', async () => {
    inUse(); await mount(<Goals />); await tap('Start shared review'); srv.down = true; await type('What helped? (optional)', 'Overtime')
    await as('bo'); srv.down = false; await act(() => goals.look(true)); await tap('Start shared review')
    expect(input('What helped? (optional)').value).toBe(''); expect(JSON.stringify(srv.reviews)).not.toContain('Overtime')
  })
  it('shows as done as soon as the phone knows it is', async () => {
    inUse(); await mount(<Goals />); await tap('Start shared review'); await decide()
    ready({ do: 'review-skip', review: srv.reviews[0].id, side: 'ours', due: TODAY, over: srv.reviews[0].rev }, 'bo'); await act(() => goals.look(true))
    expect(text()).toContain('This review is already done')
  })
  it('does not skip over what the other person answered, seen or not', async () => {
    for (const refresh of [false, true]) {
      srv.goals = []; srv.reviews = []; inUse(); await act(() => goals.look(true)); if (!refresh) await mount(<Goals />)
      await tap('Start shared review')
      ready({ do: 'review-draft', review: 'r1', side: 'ours', due: TODAY, over: 0, draft: { page: null, results: {}, items: {}, actions: { bo: 'Sell the skis' } } }, 'bo')
      if (refresh) await act(() => goals.look(true))
      await tap('Skip this month'); expect(srv.reviews[0].doc).toMatchObject({ outcome: null, draft: { actions: { bo: 'Sell the skis' } } }); expect(text()).toContain('already started')
      await tap('Skip anyway'); expect(srv.reviews[0].doc.outcome).toBe('skipped')
    }
  })
  it('goes back to an answer that is no longer possible', async () => {
    inUse(); await mount(<Goals />); await tap('Start shared review'); await tap('Adjust'); await type('By when (optional)', '2027-04-26'); await tap('Continue'); await decide(); await tap('Continue')
    expect(text()).toContain('Before you finish'); vi.setSystemTime(new Date(2027, 3, 26, 12)); await as('ann'); await act(() => goals.look(true)); await tap('Start shared review')
    expect(text()).toMatch(/Emergency fund.*Choose a day still to come/)
  })
  it('saves nothing when it is only opened and closed', async () => {
    inUse(); await mount(<Goals />); await tap('Start shared review'); await decide(); await act(async () => { useUI.getState().closeAll() }); await settle()
    const { rev } = srv.reviews[0], turned = x => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).reverse().map(([k, v]) => [k, turned(v)])) : x)
    srv.reviews[0].doc = turned(srv.reviews[0].doc); await act(() => goals.look(true))
    await tap('Start shared review'); await act(async () => { useUI.getState().closeAll() }); await settle(); expect(srv.reviews[0].rev).toBe(rev)
  })
  it('starts each page at its heading', async () => {
    inUse(); await mount(<Goals />); await tap('Start shared review'); await decide()
    expect(document.activeElement.textContent).toBe('Car loan')
  })
  it('can be skipped', async () => {
    inUse(); await mount(<Goals />); await tap('Start shared review'); await tap('Skip this month'); expect(srv.reviews[0].doc.outcome).toBe('skipped')
  })
})

it('has French for all of it', async () => {
  inUse(); await setLang('fr'); await mount(<Goals />)
  expect(text()).toContain('7 000 $')
  expect(text()).not.toMatch(/\b(Ours|Just me|left|to go|review)\b/i)
  await tap('Car loan'); expect(text()).not.toMatch(/Balance|started|Steps|Update|History|Drop/)
})
