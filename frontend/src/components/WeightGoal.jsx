// The way to the goal weight (lib/weight-goal.ts): how far, the steps, and the goals before it.
// WeightGoal stands under the body-weight chart; WeightNext is its one line on Today.
import { useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { useFood } from '../lib/food/live.ts'
import { answersOf, limited } from '../lib/food/plan.ts'
import { parseAmount } from '../lib/food/values.ts'
import { shiftDay } from '../lib/food/diary.ts'
import { fmtDate, fmtNum, todayISO } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { hold, pastGoals, progress, suggestedStart } from '../lib/weight-goal.ts'
import { goalSheet } from '../sheets.jsx'
import Icon from './Icon.jsx'
import { Field } from './entry-parts.jsx'
import './weight-goal.css'

const round1 = x => Math.round(x * 10) / 10
/** With the year only where the day alone could be another one. */
const day = d => fmtDate(d, false, d < shiftDay(todayISO(), -180) || d > shiftDay(todayISO(), 180))
/** What is left, never "0" while there is something left. */
const left = (a, b) => fmtNum(Math.max(0.1, round1(Math.abs(a - b))))

function useProgress() {
  const S = useStore(s => s.S)
  const docs = useFood(s => s.docs)
  const today = todayISO()
  const p = useMemo(() => progress(S, today), [S.bodyweight, S.targetW, S.weightStart, S.unit, today]) // eslint-disable-line react-hooks/exhaustive-deps
  // As with food targets: nothing is suggested under 18, pregnant or breastfeeding.
  return { S, today, p: limited(answersOf(docs, S), Number(today.slice(0, 4))) ? null : p }
}

function AskStart({ S, today }) {
  const [guess] = useState(() => suggestedStart(S, today))
  const [text, setText] = useState(guess ? String(guess.w) : '')
  const w = parseAmount(text)
  const save = e => {
    e.preventDefault()
    if (w === null) return
    useStore.getState().update(s => { s.weightStart = { d: guess.d, w } })
  }
  if (!guess) return <p className="wg-note">{t('Log your weight to see your steps to {0}.', fmtNum(S.targetW) + ' ' + S.unit)}</p>
  return <form className="wg-ask" onSubmit={save}>
    <h4>{t('Where did you start?')}</h4>
    <p className="wg-note">{t('With a starting weight you see how far you’ve come. This one is from {0}.', day(guess.d))}</p>
    <div className="wg-row">
      <Field label={t('Starting weight')} value={text} onChange={setText} suffix={S.unit} inputMode="decimal" maxLength={6} />
      <button type="submit" className="fd-pill on" disabled={w === null || w === S.targetW}>{t('Save')}</button>
    </div>
  </form>
}

function Steps({ p, unit }) {
  const [all, showAll] = useState(false)
  // The last reached, the next two and the goal say enough; the rest is a tap away.
  const at = p.next ? p.steps.indexOf(p.next) : p.steps.length
  const shown = all ? p.steps : p.steps.filter((s, i) => (i >= at - 1 && i <= at + 1) || i === p.steps.length - 1)
  return <>
    <ol className="wg-steps">
      {shown.map(s => {
        const goal = s === p.steps.at(-1)
        const when = s.reached ? (s.on ? t('Reached {0}', day(s.on)) : t('Reached')) : s.around ? t('around {0}', day(s.around)) : null
        return <li key={s.w} className={s.reached ? 'done' : s === p.next ? 'next' : ''}>
          <i aria-hidden="true">{s.reached && <Icon name="check" />}</i>
          <b>{fmtNum(s.w)} {unit}</b>
          <span>{[!s.reached && (goal ? t('Goal') : s === p.next && t('Next step')), when].filter(Boolean).join(', ')}</span>
        </li>
      })}
    </ol>
    {p.steps.length > shown.length && <button type="button" className="wg-link" onClick={() => showAll(true)}>{t('All {0} steps', p.steps.length)}</button>}
  </>
}

function Past({ goals, unit }) {
  const [open, setOpen] = useState(false)
  if (!goals.length) return null
  return <div className="wg-past">
    <button type="button" className="wg-link" aria-expanded={open} onClick={() => setOpen(!open)}>{t('Past goals')}<Icon name={open ? 'chevronUp' : 'chevronDown'} /></button>
    {open && <ul>{goals.map(g => <li key={g.d + g.goal}>
      <b>{t('From {0} to {1}', fmtNum(g.w), fmtNum(g.goal) + ' ' + unit)}</b>
      <span>{g.end ? t('{0} to {1}', fmtDate(g.d, false, true), fmtDate(g.end, false, true)) : fmtDate(g.d, false, true)}</span>
    </li>)}</ul>}
  </div>
}

export default function WeightGoal() {
  const { S, today, p } = useProgress()
  const goals = useMemo(() => pastGoals(S), [S.weightGoals]) // eslint-disable-line react-hooks/exhaustive-deps
  const past = <Past goals={goals} unit={S.unit} />
  if (!p) return goals.length ? <div className="wg">{past}</div> : null
  if (p.kind === 'start') return <div className="wg"><AskStart key={S.targetW + S.unit} S={S} today={today} />{past}</div>
  if (p.kind === 'holding') return <div className="wg">
    <p className="wg-lead">{t('Holding around {0}', fmtNum(p.goal) + ' ' + S.unit)}</p>
    <button type="button" className="wg-link" onClick={goalSheet}>{t('Set a new goal')}</button>
    {past}
  </div>
  const losing = p.goal < p.start
  const lead = p.kind === 'reached' ? t('You reached your goal of {0}', fmtNum(p.goal) + ' ' + S.unit)
    : p.done === null ? t('From {0} to {1}', fmtNum(p.start), fmtNum(p.goal) + ' ' + S.unit)
      : t(losing ? '{0} of {1} lost' : '{0} of {1} gained', fmtNum(round1(p.done)), fmtNum(round1(p.total)) + ' ' + S.unit)
  return <div className="wg">
    <p className="wg-lead">{lead}</p>
    {p.done !== null && <div className="wg-bar" role="progressbar" aria-label={lead} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.done / p.total * 100)}>
      <i style={{ width: `${p.done / p.total * 100}%` }} />
    </div>}
    {p.kind === 'reached' && <div className="wg-row">
      <button type="button" className="fd-pill on" onClick={() => useStore.getState().update(s => hold(s, today))}>{t('Hold this weight')}</button>
      <button type="button" className="fd-pill" onClick={goalSheet}>{t('Set a new goal')}</button>
    </div>}
    <Steps p={p} unit={S.unit} />
    <p className="wg-note">{p.average === null ? t('A step counts once you have at least 3 recent weigh-ins.')
      : p.kind === 'reached' ? t('Your average is now {0}.', fmtNum(round1(p.average)) + ' ' + S.unit)
        : t('Your average is now {0}. Steps go by it, so one light or heavy day doesn’t count. Dates are estimates.', fmtNum(round1(p.average)) + ' ' + S.unit)}</p>
    {past}
  </div>
}

const weightGoalSheet = () => useUI.getState().openSheet(() => <div className="m1v m1-detail"><h3>{t('Goal weight')}</h3><WeightGoal /></div>)

/** `weight`: the last weigh-in, for a goal without steps. */
export function WeightNext({ weight }) {
  const { S, today, p } = useProgress()
  if (!S.targetW) return <span />
  const w = x => fmtNum(x) + ' ' + S.unit
  let text
  if (!p) text = Math.abs(S.targetW - weight) < 0.05 ? null : t(S.targetW > weight ? '{0} to gain' : '{0} to lose', left(S.targetW, weight) + ' ' + S.unit)
  else if (p.kind === 'start') text = t('See your steps to {0}', w(S.targetW))
  else if (p.kind === 'holding') text = t('Holding around {0}', w(p.goal))
  else if (p.kind === 'reached') text = t('Goal reached: {0}', w(p.goal))
  // A new step is named for three days, then the line looks ahead again.
  else if (p.last?.on && p.last.on > shiftDay(today, -3)) text = t('{0} reached. Next: {1}', w(p.last.w), w(p.next.w))
  else text = p.average === null ? t('Next: {0}', w(p.next.w)) : t('Next: {0}, {1} to go', w(p.next.w), left(p.average, p.next.w))
  if (!text) return <span />
  if (!p) return <span className="small muted">{text}</span>
  return <button type="button" className="wg-next" onClick={weightGoalSheet}><Icon name="target" /><span>{text}</span></button>
}
