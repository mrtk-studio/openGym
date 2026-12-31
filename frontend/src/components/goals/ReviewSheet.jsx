// The monthly review, one goal at a time. What was entered is saved with each page, so it can be
// left halfway and picked up on another phone, or by the other person.
import { useEffect, useRef, useState } from 'react'
import { goals, newId, useGoals } from '../../lib/goals/live.ts'
import { parseMoney } from '../../lib/goals/money.js'
import { addDays, basisOf, currentPlan, currentValue, lastFinished, onSide, progressOf, reviewDue, reviewedGoals, statusOf } from '../../lib/goals/rules.js'
import { mergeDraft } from '../../lib/goals/draft.ts'
import { t, tn } from '../../lib/i18n.js'
import { useUI } from '../../store/useUI.js'
import { Field, Pills } from '../entry-parts.jsx'
import Icon from '../Icon.jsx'
import { DateField, NoteField, Pill, SaveButton } from './parts.jsx'
import { amountText, decisionText, notNumber, progressText, resultText, statusText, typedText } from './words.ts'

const EMPTY = { page: null, results: {}, items: {}, actions: {} }
const BLANK = { basis: '', value: '', ticked: [], helped: '', hindered: '', decision: null, target: '', due: '' }
const byDue = (a, b) => (currentPlan(a.doc).due ?? '9999').localeCompare(currentPlan(b.doc).due ?? '9999')
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const world = () => goals.use.getState().world

/** The draft on this screen and the one saved, brought together page by page. */
function useDraft(side, due) {
  const [id] = useState(newId)
  const saved = () => world()?.reviews.find(r => onSide(r, side) && r.due === due)
  const [draft, show] = useState(() => saved()?.doc.draft ?? EMPTY)
  // `mine` is what is on screen, `base` what the server had when they were last the same.
  const mine = useRef(draft), base = useRef(draft)
  const queue = useRef(Promise.resolve('ok'))
  const set = next => { mine.current = next; show(next) }
  /** Takes in what somebody else saved. False when the review is over. */
  const join = () => {
    const now = saved()
    if (!now || now.doc.outcome) return !now
    set(mergeDraft(base.current, mine.current, now.doc.draft ?? EMPTY))
    base.current = now.doc.draft ?? EMPTY
    return true
  }
  const command = (what, sent) => ({ do: what, review: saved()?.id ?? id, side, due, over: saved()?.rev ?? 0, draft: sent })
  const push = async () => {
    for (let i = 0; i < 3; i++) {
      if (!world() || !join()) return 'over'
      const sent = mine.current
      if (same(sent, base.current)) return 'ok'
      const r = await goals.send(command('review-draft', sent))
      if (r === 'ok') { base.current = sent; return 'ok' }
      if (r !== 'changed') return r
    }
    return 'changed'
  }
  /** One save at a time, each with the newest text. */
  const save = () => (queue.current = queue.current.then(push))
  const finish = () => (queue.current = queue.current.then(async () => {
    if (!world() || !join()) return 'over'
    const r = await goals.send(command('review-finish', mine.current))
    return r === 'changed' && !join() ? 'over' : r
  }))
  return { draft, set, save, finish }
}

function targetError(doc, item) {
  if (item.decision !== 'adjust' || doc.kind === 'steps') return null
  const target = parseMoney(item.target)
  if (target === null) return notNumber()
  if (target === currentPlan(doc).target) return null
  const now = parseMoney(item.value) ?? currentValue(doc)
  if (doc.kind === 'down') return target < now ? null : t('This has to be lower than the balance')
  return target > now ? null : t('This has to be higher than the total')
}

export default function ReviewFlow({ side, today, close }) {
  const { world: all, me } = useGoals()
  const [due] = useState(() => reviewDue(all, side, today))
  const { draft: kept, set, save, finish } = useDraft(side, due)
  const [state, setState] = useState({ busy: false, failed: null, over: false })
  const top = useRef(null)
  const leave = useRef(null)
  const done = useRef(false)
  leave.current = () => { if (due && !done.current) void save() }
  useEffect(() => () => leave.current(), [])

  const list = reviewedGoals(all, side).sort(byDue)
  // An answer given before the goal changed elsewhere is asked again. Its notes are kept.
  const items = Object.fromEntries(list.filter(g => kept.items[g.id]).map(g => {
    const item = kept.items[g.id]
    return [g.id, item.basis === basisOf(g.doc) ? item : { ...item, value: '', ticked: [], decision: null, target: '', due: '' }]
  }))
  const draft = { ...kept, items }
  const last = lastFinished(all, side)?.doc.actions ?? []
  const people = side === 'ours' ? [...all.people].sort((a, b) => (b.id === me) - (a.id === me)) : [{ id: me }]
  const nameOf = id => (id === me ? t('You') : all.people.find(p => p.id === id)?.name ?? '')
  const pages = [...(last.length ? ['last'] : []), ...list.map(g => g.id), 'actions', 'summary']
  // Never past a goal without a decision: one may have been added or changed since.
  const wanted = Math.max(0, pages.indexOf(draft.page ?? ''))
  const open = pages.findIndex(p => list.some(g => g.id === p) && !items[p]?.decision)
  const step = open >= 0 && open < wanted ? open : wanted
  const page = pages[step]
  const shown = useRef(page)
  useEffect(() => {
    if (shown.current === page) return
    shown.current = page
    const box = top.current?.closest('.sheet')
    if (box) box.scrollTop = 0
    top.current?.querySelector('h4')?.focus({ preventScroll: true })
  }, [page])

  if (!due || state.over) return <p className="gx-plain" role="status">{t('This review is already done.')}</p>

  const held = list.find(g => g.id === page), goal = held?.doc
  const item = items[page] ?? BLANK
  // The page is kept with it: a goal that had to be asked again stays on screen while it is answered.
  const setItem = change => set({ ...draft, page, items: { ...draft.items, [page]: { ...item, ...change, basis: basisOf(goal) } } })
  const heard = r => { if (r === 'over') setState({ busy: false, failed: null, over: true }) }
  const go = by => { set({ ...draft, page: pages[step + by] ?? null }); void save().then(heard) }
  const end = async (work, said) => {
    setState({ busy: true, failed: null, over: false })
    const r = await work()
    if (r === 'ok') { done.current = true; useUI.getState().toast(said); return close() }
    setState({ busy: false, failed: r, over: r === 'over' })
  }
  const skip = () => end(async () => {
    const r = await goals.send({ do: 'review-skip', review: newId(), side, due })
    return r === 'changed' ? 'over' : r
  }, t('Review skipped'))

  const badValue = item.value.trim() !== '' && parseMoney(item.value) === null
  const badTarget = goal ? targetError(goal, item) : null
  const badDue = item.decision === 'adjust' && item.due !== '' && item.due !== currentPlan(goal).due && item.due <= today
  const canGo = goal ? !!item.decision && !badValue && !badTarget && !badDue : true

  return <div className="gx-body" ref={top}>
    <div className="gx-steps" role="progressbar" aria-label={t('Review progress')} aria-valuemin={1} aria-valuemax={pages.length} aria-valuenow={step + 1}>
      {pages.map((p, i) => <i key={p} className={i <= step ? 'on' : ''} />)}
    </div>

    {page === 'last' && <>
      <h4 tabIndex={-1} className="gx-page-h">{t('How did last month’s actions go?')}</h4>
      {last.map(a => <section key={a.id} className="fd-card gx-stack">
        <p className="gx-plain">{a.text}</p>
        <Pills label={nameOf(a.by)} options={['done', 'partly', 'not-done'].map(id => ({ id, label: resultText(id) }))} value={draft.results[a.id] ?? null}
          onChange={r => set({ ...draft, results: { ...draft.results, [a.id]: r } })} />
      </section>)}
    </>}

    {goal && <>
      <div>
        <h4 tabIndex={-1} className="gx-page-h">{goal.name}</h4>
        <p className="gx-small fd-num">{[progressText(progressOf(goal), goal.kind, goal.unit), statusText(statusOf(goal, today), goal.unit)].filter(Boolean).join(' · ')}</p>
      </div>
      {item.basis && item.basis !== basisOf(goal) && <p className="fd-card gx-plain" role="status">{t('This goal changed since you answered, so it is asked again. Your notes are kept.')}</p>}
      {goal.kind === 'steps'
        ? goal.steps.some(s => !s.done) && <div role="group" aria-label={t('Finished since')} className="fd-field">
          <p aria-hidden="true">{t('Finished since')}</p>
          {goal.steps.filter(s => !s.done).map(s => {
            const on = item.ticked.includes(s.id)
            return <button key={s.id} type="button" role="checkbox" aria-checked={on} className="gx-check" onClick={() => setItem({ ticked: on ? item.ticked.filter(x => x !== s.id) : [...item.ticked, s.id] })}>
              <span className={'gx-tick' + (on ? ' on' : '')} aria-hidden="true">{on && <Icon name="check" />}</span>{s.label}
            </button>
          })}
        </div>
        : <div>
          <Field label={goal.kind === 'down' ? t('Balance today') : t('Total today')} value={item.value} onChange={value => setItem({ value })} suffix={goal.unit} inputMode="decimal" maxLength={40} error={badValue ? notNumber() : null} />
          <p className="gx-small">{t('Leave empty if it is still {0}', amountText(currentValue(goal), goal.unit))}</p>
        </div>}
      <NoteField label={t('What helped? (optional)')} value={item.helped} onChange={helped => setItem({ helped })} />
      <NoteField label={t('What got in the way? (optional)')} value={item.hindered} onChange={hindered => setItem({ hindered })} />
      <Pills label={t('From here')} options={[{ id: 'keep', label: t('Keep') }, ...['adjust', 'pause', 'drop'].map(id => ({ id, label: decisionText(id) }))]} value={item.decision}
        onChange={decision => setItem(decision === 'adjust' && item.decision !== 'adjust'
          ? { decision, target: typedText(currentPlan(goal).target), due: currentPlan(goal).due ?? '' } : { decision })} />
      {item.decision === 'adjust' && <>
        {goal.kind !== 'steps' && <Field label={t('New target')} value={item.target} onChange={target => setItem({ target })} suffix={goal.unit} inputMode="decimal" maxLength={40} error={badTarget} />}
        <DateField label={t('By when (optional)')} value={item.due} onChange={d => setItem({ due: d })} min={addDays(today, 1)} error={badDue ? t('Choose a day still to come') : null} />
      </>}
    </>}

    {page === 'actions' && <>
      <div>
        <h4 tabIndex={-1} className="gx-page-h">{t('One action for this month')}</h4>
        <p className="gx-small">{t('Small enough to finish. The next review starts by asking about it.')}</p>
      </div>
      {people.map(p => <Field key={p.id} label={nameOf(p.id)} value={draft.actions[p.id] ?? ''} maxLength={2000} onChange={text => set({ ...draft, actions: { ...draft.actions, [p.id]: text } })} />)}
    </>}

    {page === 'summary' && <>
      <h4 tabIndex={-1} className="gx-page-h">{t('Before you finish')}</h4>
      <dl className="fd-card gx-sum">
        {list.map(({ id, doc }) => {
          const entry = items[id] ?? BLANK, value = parseMoney(entry.value)
          const what = doc.kind === 'steps' ? (entry.ticked.length ? tn('{0} step finished', '{0} steps finished', entry.ticked.length) : t('No step finished'))
            : value === null ? t('Still {0}', amountText(currentValue(doc), doc.unit)) : t('Now {0}', amountText(value, doc.unit))
          return <div key={id}><dt>{doc.name}</dt><dd className="fd-num">{what} · {entry.decision && decisionText(entry.decision)}</dd></div>
        })}
        {people.map(p => <div key={p.id}><dt>{nameOf(p.id)}</dt><dd>{draft.actions[p.id]?.trim() || t('No action this month')}</dd></div>)}
      </dl>
    </>}

    {page === 'summary'
      ? <SaveButton saver={state} message={state.failed === 'changed' ? t('Somebody changed this meanwhile. Look it over, then finish.') : undefined} onClick={() => end(finish, t('Review finished'))}>{t('Finish')}</SaveButton>
      : <>
        <div role="alert">{state.failed && <p className="gx-said">{state.failed === 'offline' ? t('Not saved, the server did not answer. Try again.') : t('Somebody changed this meanwhile. Look it over, then finish.')}</p>}</div>
        <Pill tone="strong" className="gx-wide gx-go" disabled={!canGo || state.busy} onClick={() => go(1)}>{t('Continue')}</Pill>
      </>}
    <div className="gx-between">
      {step > 0 ? <Pill tone="plain" onClick={() => go(-1)}>{t('Previous')}</Pill> : <span />}
      {step === 0 && <Pill tone="plain" disabled={state.busy} onClick={skip}>{t('Skip this month')}</Pill>}
    </div>
  </div>
}
