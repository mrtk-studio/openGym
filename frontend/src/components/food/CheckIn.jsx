// The weekly check-in on the Food screen (lib/food/plan.ts). It suggests, never decides.
import { useMemo, useState } from 'react'
import { splitAt } from '../../lib/food/expenditure.ts'
import { decide, saveSetup } from '../../lib/food/log.ts'
import { checkIn } from '../../lib/food/plan.ts'
import { parseAmount } from '../../lib/food/values.ts'
import { dateLocale, t, tn } from '../../lib/i18n.js'
import { useStore } from '../../store/useStore.js'
import { Field, undoToast } from '../entry-parts.jsx'
import { useFoodWords } from './parts.jsx'

const signed = x => (Math.round(x * 10) / 10 + 0).toLocaleString(dateLocale(), { maximumFractionDigits: 1, signDisplay: 'exceptZero' }).replace('-', '−')

function missing({ days, weighIns, spread }) {
  const list = [days && tn('{0} more full day', '{0} more full days', days), weighIns && tn('{0} more weigh-in', '{0} more weigh-ins', weighIns),
    spread && t('weigh-ins spread over at least 10 days')].filter(Boolean)
  return list.length ? list.join(', ') : t('a few more days')
}

/** An estimate, so not to the last calorie. */
const about = x => Math.round(x / 10) * 10

export default function CheckIn({ docs, today }) {
  const w = useFoodWords()
  const S = useStore(s => s.S)
  const c = useMemo(() => checkIn(docs, S, today), [docs, S.bodyweight, S.targetW, S.rateGoal, S.sex, S.birthYear, S.unit, today])
  const [edited, edit] = useState(null)
  if (!c) return null

  if (c.kind === 'paused') return <section className="m1-tile fd-check fd-paused" aria-label={t('Weekly check-in')}>
    <h2>{t('Check-ins are paused')}</h2>
    <button type="button" className="fd-pill" onClick={() => saveSetup({ paused: false })}>{t('Resume')}</button>
  </section>
  if (c.kind === 'waiting') return <section className="m1-tile fd-check" aria-label={t('Weekly check-in')}>
    <h2>{t('Weekly check-in')}</h2>
    <p>{t('Once there is enough to go on, we suggest a better target. Still needed: {0}.', missing(c))}</p>
  </section>

  const kcal = edited === null ? c.target.kcal : parseAmount(edited)
  const use = () => {
    const own = edited !== null && kcal !== c.target.kcal
    const { kcal: _kcal, ...macros } = c.target
    const target = own ? { kcal, ...splitAt(kcal, macros) } : c.target
    edit(null)
    undoToast(t('Target set: {0} kcal', w.whole(kcal)), decide(today, own ? 'edited' : 'used', c.burn, target))
  }
  return <section className="m1-tile fd-check" aria-label={t('Weekly check-in')}>
    <h2>{t('Weekly check-in')}</h2>
    <p>{t('Last 3 weeks: about {0} kcal a day, trend {1} a week', w.whole(c.intake), `${signed(c.perWeek)}\u00a0${S.unit}`)}</p>
    <dl className="fd-steps fd-num">
      <div><dt>{t('Estimated burn')}</dt><dd>{w.whole(about(c.burn))} <span>{t('was {0}', w.whole(about(c.burnWas)))}</span></dd></div>
      <div><dt>{t('Suggested target')}</dt><dd>{w.whole(c.target.kcal)} <span>{c.steady ? t('no change') : t('now {0}', w.whole(c.now))}</span></dd></div>
    </dl>
    <p>{c.reached ? t('You’ve reached your goal weight, so this target holds it.') : t('Moves gradually, so one odd week can’t swing it.')}</p>
    {edited !== null && <Field label={t('New target')} value={edited} onChange={edit} suffix="kcal" inputMode="decimal" maxLength={6} autoFocus />}
    <div className="fd-pills">
      <button type="button" className="fd-pill on" disabled={kcal === null} onClick={use}>{kcal === null ? t('Use this target') : t(c.steady && kcal === c.now ? 'Keep {0}' : 'Use {0}', w.whole(kcal))}</button>
      {edited === null && <button type="button" className="fd-pill" onClick={() => edit(w.typed(c.target.kcal))}>{t('Edit')}</button>}
      <button type="button" className="fd-pill" onClick={() => { edit(null); undoToast(t('Skipped until next week'), decide(today, 'skipped', c.burn, null)) }}>{t('Skip')}</button>
    </div>
    <button type="button" className="fd-save" onClick={() => undoToast(t('Check-ins are paused'), saveSetup({ paused: true }))}>{t('Pause check-ins')}</button>
  </section>
}
