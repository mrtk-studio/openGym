// Adds a goal, or changes one. What it is and where it started stay as they were set.
import { useState } from 'react'
import { same } from '../../lib/goals/draft.ts'
import { activeCount, draftOf } from '../../lib/goals/list.ts'
import { goals, newId, useGoals } from '../../lib/goals/live.ts'
import { parseMoney } from '../../lib/goals/money.js'
import { currentValue } from '../../lib/goals/rules.js'
import { t } from '../../lib/i18n.js'
import { useUI } from '../../store/useUI.js'
import { Field, Pills, RoundButton } from '../entry-parts.jsx'
import Icon from '../Icon.jsx'
import { DateField, NoteField, Pill, SaveButton, useSaver } from './parts.jsx'
import { amountText, dayText, notNumber, typedText } from './words.ts'

const MOST = 50
const unread = value => (value.trim() && parseMoney(value) === null ? notNumber() : null)

/** Steps, or milestones, each with an optional date. */
function Lines({ kind, lines, onChange, errorOf, min }) {
  const step = kind === 'step'
  const set = (id, change) => onChange(lines.map(l => (l.id === id ? { ...l, ...change } : l)))
  return <fieldset className="gx-lines">
    <legend>{step ? t('Its steps') : t('Milestones (optional)')}</legend>
    {lines.map((line, i) => <div key={line.id}>
      <Field label={step ? t('Step {0}', i + 1) : t('Milestone {0}', i + 1)} value={line.text} onChange={text => set(line.id, { text })}
        inputMode={step ? 'text' : 'decimal'} maxLength={step ? 80 : 20} error={errorOf?.(line)} />
      <RoundButton icon="xmark" label={step ? t('Remove step {0}', i + 1) : t('Remove milestone {0}', i + 1)} onClick={() => onChange(lines.filter(l => l.id !== line.id))} />
      <DateField label={t('By when (optional)')} value={line.due} onChange={due => set(line.id, { due })} min={min} />
    </div>)}
    {lines.length < MOST && <Pill onClick={() => onChange([...lines, { id: newId(), text: '', due: '' }])}><Icon name="plus" />{step ? t('Add a step') : t('Add a milestone')}</Pill>}
  </fieldset>
}

const textOf = d => ({
  name: d.name, target: typedText(d.target), due: d.due ?? '', why: d.why,
  steps: d.steps.map(s => ({ id: s.id, text: s.label, due: s.due ?? '' })), milestones: d.milestones.map(m => ({ id: m.id, text: typedText(m.amount), due: m.due ?? '' }))
})
const blank = { name: '', target: '', due: '', why: '', steps: [], milestones: [] }

/** What the plan says now, for someone whose own changes were made over an older one. */
function Theirs({ draft, mine, today }) {
  const numbers = draft.kind !== 'steps'
  const rows = [
    draft.name !== mine.name && [t('Goal'), draft.name],
    numbers && draft.target !== mine.target && [t('Target amount'), amountText(draft.target, draft.unit)],
    draft.due !== mine.due && [t('By when'), draft.due ? dayText(draft.due, today) : t('no date')],
    draft.why !== mine.why && [t('Why it matters'), draft.why || '–'],
    !same(draft.steps, mine.steps) && [t('Its steps'), draft.steps.map(s => s.label).join(', ')],
    !same(draft.milestones, mine.milestones) && [t('Milestones'), draft.milestones.map(m => amountText(m.amount, draft.unit)).join(', ') || '–']
  ].filter(Boolean)
  return <ul className="gx-items">{rows.map(([label, value]) => <li key={label}>{label}: {value}</li>)}</ul>
}

/** `held` is the goal being changed, or nothing for a new one. */
export default function GoalForm({ held, today, onDone }) {
  const { world } = useGoals()
  const saver = useSaver()
  const [id] = useState(() => held?.id ?? newId())
  // What this form started from, and over which revision it saves.
  const [base, setBase] = useState(() => held && { rev: held.rev, draft: draftOf(held) })
  const [clash, setClash] = useState(false)
  const initial = base?.draft
  const alone = !world?.household
  const [side, setSide] = useState(initial?.side ?? (alone ? 'mine' : null))
  const [kind, setKind] = useState(initial?.kind ?? null)
  const [counted, setCounted] = useState('dollars')
  const [word, setWord] = useState('')
  const [start, setStart] = useState(initial ? typedText(initial.start) : '')
  const [startDay, setStartDay] = useState(initial?.startDay ?? today)
  const [form, setForm] = useState(() => (initial ? textOf(initial) : blank))
  const set = key => value => setForm(f => ({ ...f, [key]: value }))
  const [asked, setAsked] = useState(false)
  const { name, target, due, why, steps, milestones } = form

  const numbers = kind === 'down' || kind === 'up'
  const unit = initial?.unit ?? (counted === 'dollars' ? '$' : word.trim())
  // Nothing typed means the usual end or beginning: 0.
  const from = kind === 'up' && !start.trim() ? 0 : parseMoney(start)
  const to = kind === 'down' && !target.trim() ? 0 : parseMoney(target)
  const over = held ? currentValue(held.doc) : from
  const wrong = numbers && over !== null && to !== null && to !== initial?.target && (kind === 'down' ? to >= over : to <= over)
  const wrongWay = !wrong ? null : kind === 'down'
    ? (held ? t('The target has to be lower than where it is now') : t('The target has to be lower than the start'))
    : (held ? t('The target has to be higher than where it is now') : t('The target has to be higher than the start'))
  /** Anywhere between the start and the target. One left as it was is not questioned. */
  const markError = line => {
    const amount = parseMoney(line.text)
    if (!line.text.trim()) return null
    if (amount === null) return notNumber()
    if (from === null || to === null || initial?.milestones.some(m => m.id === line.id && m.amount === amount)) return null
    return amount < Math.min(from, to) || amount > Math.max(from, to) ? t('This has to be between the start and the target') : null
  }
  const startError = startDay > today ? t('Choose today or an earlier day') : null
  const dueError = due && due !== initial?.due && due <= today ? t('Choose a day still to come') : null
  const filled = steps.filter(s => s.text.trim()), marks = milestones.filter(m => m.text.trim())
  const ready = name.trim() && side && kind && startDay && !startError && !dueError &&
    (numbers ? from !== null && to !== null && !wrongWay && unit && marks.every(m => markError(m) === null) : filled.length > 0)
  const draft = ready ? {
    name: name.trim(), side, kind, unit: numbers ? unit : '', why: why.trim(), start: numbers ? from : 0, target: numbers ? to : 0, startDay, due: due || null,
    steps: numbers ? [] : filled.map(s => ({ id: s.id, label: s.text.trim(), due: s.due || null })),
    milestones: numbers ? marks.map(m => ({ id: m.id, amount: parseMoney(m.text), due: m.due || null })) : []
  } : null

  const submit = async () => {
    if (!draft) return
    if (!held) {
      if (activeCount(world) >= 5 && !asked) return setAsked(true)
      return saver.save({ do: 'add', goal: id, draft }, sent => { if (sent === 'ok') useUI.getState().toast(t('Added: {0}', draft.name)); onDone() })
    }
    const edit = rev => saver.save({ do: 'edit', goal: id, over: rev, draft }, onDone)
    if (await edit(base.rev) !== 'changed') return
    const now = goals.use.getState().world?.goals.find(g => g.id === id)
    if (!now) return
    const theirs = { rev: now.rev, draft: draftOf(now) }
    // Only a number was added meanwhile: nothing here is out of date.
    if (same(theirs.draft, base.draft) && await edit(now.rev) !== 'changed') return
    setBase(theirs)
    setClash(true)
  }

  return <form className="gx-body" onSubmit={e => { e.preventDefault(); void submit() }}>
    <Field label={t('Goal')} value={name} onChange={set('name')} maxLength={80} />
    {!held && <>
      <div>
        <Pills label={t('Whose is it?')} options={[...(alone ? [] : [{ id: 'ours', label: t('Ours') }]), { id: 'mine', label: t('Just me') }]} value={side} onChange={setSide} />
        {side && <p className="gx-small">{side === 'ours'
          ? t('Both of you can see and change it.')
          : t('Never shown to anyone else in the app. Whoever manages the database could still look.')}</p>}
      </div>
      <Pills label={t('What kind?')} options={[{ id: 'down', label: t('Pay down') }, { id: 'up', label: t('Build up') }, { id: 'steps', label: t('Step by step') }]} value={kind} onChange={setKind} />
    </>}
    {numbers && <>
      {!held && <Pills label={t('Counted in')} options={[{ id: 'dollars', label: t('Dollars') }, { id: 'other', label: t('Something else') }]} value={counted} onChange={setCounted} />}
      {!held && counted === 'other' && <Field label={t('Counted in what?')} value={word} onChange={setWord} maxLength={40} placeholder={t('Such as books')} />}
      <div className={held ? '' : 'fd-two gx-top'}>
        {!held && <Field label={kind === 'down' ? t('Balance at the start') : t('Amount at the start')} value={start} onChange={setStart} inputMode="decimal" suffix={unit}
          placeholder={kind === 'up' ? '0' : undefined} error={unread(start)} />}
        <Field label={t('Target amount')} value={target} onChange={set('target')} inputMode="decimal" suffix={unit} placeholder={kind === 'down' ? '0' : undefined} error={unread(target) ?? wrongWay} />
      </div>
    </>}
    {kind === 'steps' && <Lines kind="step" lines={steps} onChange={set('steps')} min={startDay} />}
    {kind && <>
      <div className={held ? '' : 'fd-two gx-top'}>
        {!held && <DateField label={t('Start date')} value={startDay} onChange={setStartDay} max={today} error={startError} />}
        <DateField label={t('By when (optional)')} value={due} onChange={set('due')} min={startDay || undefined} error={dueError} />
      </div>
      {numbers && <Lines kind="milestone" lines={milestones} onChange={set('milestones')} errorOf={markError} min={startDay} />}
      <NoteField label={t('Why it matters (optional)')} value={why} onChange={set('why')} />
    </>}
    {clash && <section className="fd-card" role="alert">
      <h4>{t('This goal changed while you were editing. It now says:')}</h4>
      {draft && <Theirs draft={base.draft} mine={draft} today={today} />}
      <Pill onClick={() => { setForm(textOf(base.draft)); setClash(false); saver.clear() }}>{t('Use this version')}</Pill>
    </section>}
    <div role="status">{asked && !saver.failed && <p className="gx-plain">{t('You already have five. Add it anyway?')}</p>}</div>
    <SaveButton saver={saver} disabled={!ready} message={clash && saver.failed !== 'offline' && saver.failed !== 'refused' ? '' : undefined}>
      {held ? (clash ? t('Save mine') : t('Save')) : asked ? t('Add anyway') : t('Add goal')}
    </SaveButton>
  </form>
}
