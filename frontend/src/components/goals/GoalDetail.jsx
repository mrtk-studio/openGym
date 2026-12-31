// One goal: where it stands, what it takes, its steps, milestones and whole history.
import { canDelete, currentPlan, currentValue, monthlyNeed, partDone, progressOf, statusOf, targetMet } from '../../lib/goals/rules.js'
import { t } from '../../lib/i18n.js'
import Icon from '../Icon.jsx'
import { Switch } from '../ui.jsx'
import { failText, Pill, ProgressLine, useSaver } from './parts.jsx'
import { amountText, dayText, eventText, progressText, stateText, statusText } from './words.ts'

const Tick = ({ done }) => <span className={'gx-tick' + (done ? ' on' : '')} aria-hidden="true">{done && <Icon name="check" />}</span>

function rowsOf(doc, say) {
  const { unit, plans: [first] } = doc
  return [
    { id: 'start', day: first.day, by: first.by, order: -1, title: doc.kind === 'steps' ? t('Started') : t('Started at {0}', amountText(first.value, unit)) },
    ...doc.updates.map((u, i) => ({
      id: u.id, day: u.day, by: u.by, order: i, title: amountText(u.value, unit), note: u.note, gone: u.removed, update: u.removed ? null : u,
      mark: u.removed ? t('Removed') : u.was !== null ? t('Corrected, was {0}', amountText(u.was, unit)) : null
    })),
    ...doc.events.map((e, i) => ({ id: e.id, day: e.day, by: e.by, order: 1000 + i, title: say(e) }))
  ].sort((a, b) => b.day.localeCompare(a.day) || b.order - a.order)
}

export default function GoalDetail({ held, world, me, today, go, onClosed }) {
  const saver = useSaver()
  const { id, shared, doc } = held
  const { unit, kind, state } = doc
  const first = doc.plans[0], plan = currentPlan(doc)
  const active = state === 'active', running = active || state === 'paused'
  const met = active && targetMet(doc)
  const status = statusOf(doc, today)
  const need = active ? monthlyNeed(doc, today) : null
  const forecast = need && (need.monthly
    ? t('{0} a month gets you there by {1}', amountText(need.amount, unit), dayText(plan.due, today))
    : t('{0} to go by {1}', amountText(need.amount, unit), dayText(plan.due, today)))
  const progress = progressText(progressOf(doc), kind, unit)
  const of = kind === 'down' ? t('Balance {0}, started at {1}', amountText(currentValue(doc), unit), amountText(first.value, unit))
    : kind === 'up' ? t('{0} of {1}', amountText(currentValue(doc), unit), amountText(plan.target, unit))
      : plan.due ? t('Due {0}', dayText(plan.due, today)) : null
  const moved = first.due !== plan.due || first.target !== plan.target
  const was = [first.due ? dayText(first.due, today) : t('no date'), ...(kind === 'steps' ? [] : [amountText(first.target, unit)])].join(', ')
  const who = by => (by === me ? t('You') : world.people.find(p => p.id === by)?.name ?? '')
  const send = (cmd, then) => { void saver.save({ goal: id, ...cmd }, then) }
  const setState = to => send({ do: 'state', state: to }, to === 'reached' ? onClosed : undefined)
  const change = () => go({ at: 'edit', id })

  return <div className="gx-body gx-stack">
    <div role="alert" className="gx-stuck">{saver.failed && <p className="gx-sticky">{saver.failed === 'offline' ? t('Not saved, the server did not answer. Try again.') : failText(saver.failed)}</p>}</div>
    <section className="fd-card" aria-label={t('Where it stands')}>
      <p className="gx-big fd-num">{progress}</p>
      <p className="fd-num">{[shared ? t('Ours') : t('Just me'), active ? statusText(status, unit) : stateText(state)].filter(Boolean).join(' · ')}</p>
      <ProgressLine part={partDone(doc)} />
      {of && <p className="gx-small fd-num">{of}</p>}
      {forecast && !doc.setback && <p className="gx-need fd-num">{forecast}</p>}
      {moved && <p className="gx-small fd-num">{t('Was: {0}', was)}</p>}
      {active && doc.setback && <div className="gx-ask" role="status">
        <p className="gx-plain">{t('It moved the other way this time.')} {forecast ? forecast + '.' : ''}</p>
        <div className="gx-row"><Pill onClick={change}>{t('Change the plan')}</Pill><Pill disabled={saver.busy} onClick={() => send({ do: 'keep-plan' })}>{t('Keep it')}</Pill></div>
      </div>}
      {status?.k === 'past-date' && !doc.setback && <div className="gx-ask"><Pill onClick={change}>{t('Change the plan')}</Pill></div>}
    </section>

    {met && <button type="button" className="fd-main" disabled={saver.busy} onClick={() => setState('reached')}>{t('Mark as reached')}</button>}
    {active && kind !== 'steps' && (met
      ? <Pill className="gx-wide" onClick={() => go({ at: 'update', id })}>{t('Update')}</Pill>
      : <button type="button" className="fd-main" onClick={() => go({ at: 'update', id })}>{t('Update')}</button>)}

    {kind === 'steps' && <section className="fd-card"><h4>{t('Its steps')}</h4>
      {doc.steps.map(s => <button key={s.id} type="button" role="checkbox" aria-checked={!!s.done} className="gx-check" disabled={!running || saver.busy}
        onClick={() => send({ do: 'step', step: s.id, done: !s.done })}>
        <Tick done={!!s.done} /><span className="grow">{s.label}</span>
        {(s.done || s.due) && <small>{s.done ? t('Done {0}', dayText(s.done, today)) : s.due < today ? t('Late, was due {0}', dayText(s.due, today)) : t('Due {0}', dayText(s.due, today))}</small>}
      </button>)}
    </section>}
    {doc.why && <section className="fd-card"><h4>{t('Why it matters')}</h4><p className="gx-small">{doc.why}</p></section>}
    {doc.milestones.length > 0 && <section className="fd-card"><h4>{t('Milestones')}</h4>
      <ul className="gx-items">{doc.milestones.map(m => <li key={m.id}>
        <Tick done={!!m.reached} /><span className="grow fd-num">{amountText(m.amount, unit)}</span>
        {(m.reached || m.due) && <small>{m.reached ? t('Reached {0}', dayText(m.reached, today)) : t('Due {0}', dayText(m.due, today))}</small>}
      </li>)}</ul>
    </section>}
    <section className="fd-card"><h4>{t('History')}</h4>
      <ol className="gx-items gx-hist">{rowsOf(doc, e => eventText(e, unit, today)).map(h => {
        const detail = [dayText(h.day, today), shared && who(h.by)].filter(Boolean).join(' · ')
        return <li key={h.id}>
          <div><span className={'fd-num' + (h.gone ? ' gone' : '')}>{h.title}</span><small>{[detail, h.mark].filter(Boolean).join(' · ')}</small>{h.note && <p className="gx-small">{h.note}</p>}</div>
          {h.update && <Pill tone="plain" aria-label={t('Change {0}, {1}', h.title, detail)} onClick={() => go({ at: 'correct', id, update: h.id })}>{t('Change')}</Pill>}
        </li>
      })}</ol>
    </section>

    {!shared && running && <div className="fd-card gx-switch">
      <div><h4>{t('Show on Today')}</h4><p className="gx-small">{t('Anyone who sees your screen can read it there')}</p></div>
      <Switch checked={doc.onToday} disabled={saver.busy} aria-label={t('Show on Today')} onChange={on => send({ do: 'on-today', on })} />
    </div>}
    <div className="gx-row">
      {active && <Pill onClick={change}>{t('Edit')}</Pill>}
      {!shared && running && world.household && <Pill onClick={() => go({ at: 'share', id })}>{t('Share it')}</Pill>}
      {active && <Pill disabled={saver.busy} onClick={() => setState('paused')}>{t('Pause')}</Pill>}
      {state === 'paused' && <Pill disabled={saver.busy} onClick={() => setState('active')}>{t('Resume')}</Pill>}
      {!running && <Pill disabled={saver.busy} onClick={() => setState('active')}>{t('Reopen')}</Pill>}
      {active && !met && <Pill disabled={saver.busy} onClick={() => setState('reached')}>{t('Mark as reached')}</Pill>}
      {running && <Pill onClick={() => go({ at: 'drop', id })}>{t('Drop')}</Pill>}
      {canDelete(held, world.reviews) && <Pill onClick={() => go({ at: 'delete', id })}>{t('Delete')}</Pill>}
    </div>
  </div>
}
