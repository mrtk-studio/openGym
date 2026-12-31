// Setting the daily target: three short steps and a result that can be changed, or just your own
// numbers. The rules are lib/food/targets.ts and plan.ts; this asks and saves.
import { useEffect, useRef, useState } from 'react'
import { splitAt } from '../../lib/food/expenditure.ts'
import { useFood } from '../../lib/food/live.ts'
import { saveSetup, setTarget, together, weighToday } from '../../lib/food/log.ts'
import { answersOf, kgOf, limited as isLimited, paceOf, problem, rangeAround, targetOn } from '../../lib/food/plan.ts'
import { MOST, pace, suggest } from '../../lib/food/targets.ts'
import { parseAmount, parseValue } from '../../lib/food/values.ts'
import { setGoalWeight, takeBackGoals } from '../../lib/weight-goal.ts'
import { rateCorridor } from '../../lib/bodyweight.js'
import { todayISO } from '../../lib/format.js'
import { dateLocale, t } from '../../lib/i18n.js'
import { useStore } from '../../store/useStore.js'
import { useUI } from '../../store/useUI.js'
import { Field, Pills, undoToast } from '../entry-parts.jsx'
import { useFoodWords, valueName } from './parts.jsx'

const MACROS = ['protein', 'carbs', 'fat']
const PACES = { lb: { lose: [0.5, 0.7, 1], gain: [0.25, 0.5] }, kg: { lose: [0.25, 0.35, 0.5], gain: [0.1, 0.2] } }
/** The paces to pick from that this weight allows. The gentlest is always there. */
const pacesFor = (goal, weight, unit) => PACES[unit === 'lb' ? 'lb' : 'kg'][goal].filter((x, i) => !i || x <= MOST[goal] * weight / 100)
/** "0.5–1 %", the range set beside the body weight. */
const rangeText = (c, unit) => `${[c.min, c.max].map(Math.abs).sort((a, b) => a - b).map(x => x.toLocaleString(dateLocale(), { maximumFractionDigits: 2 })).join('–')}\u00a0${c.by === '%' ? '%' : unit}`
const between = (x, low, high) => x !== null && x >= low && x <= high

/** Every number of a target. Only calories are needed. */
function Numbers({ start, onUse, children }) {
  const w = useFoodWords()
  const [texts, setTexts] = useState(() => Object.fromEntries(['kcal', ...MACROS].map(n => [n, w.typed(start?.[n])])))
  const kcal = parseAmount(texts.kcal)
  const macros = Object.fromEntries(MACROS.map(n => [n, parseValue(texts[n])]))
  const unread = MACROS.filter(n => texts[n].trim() !== '' && macros[n] === null)
  const badKcal = texts.kcal.trim() !== '' && kcal === null
  const [touched, touch] = useState(false)
  // Other calories need another split, as long as nobody set the split by hand.
  const change = (n, s) => {
    const to = n === 'kcal' && start && !touched ? parseAmount(s) : null
    if (n !== 'kcal') touch(true)
    const split = to ? splitAt(to, start) : {}
    setTexts(x => ({ ...x, ...Object.fromEntries(MACROS.filter(m => m in split).map(m => [m, w.typed(split[m])])), [n]: s }))
  }
  const field = n => <Field key={n} label={valueName(n)} value={texts[n]} onChange={s => change(n, s)} maxLength={6}
    suffix={n === 'kcal' ? 'kcal' : 'g'} inputMode="decimal" error={unread.includes(n) || (n === 'kcal' && badKcal) ? t('Enter a number') : null} />
  const ready = kcal !== null && !unread.length
  return <form className="fd-target" onSubmit={e => { e.preventDefault(); if (ready) onUse({ kcal, ...macros }) }}>
    {field('kcal')}
    <div className="fd-three">{MACROS.map(field)}</div>
    <div className="fd-foot">
      <button type="submit" className="fd-main" disabled={!ready}>{t('Use this target')}</button>
      {children}
    </div>
  </form>
}

const Quiet = props => <button type="button" className="fd-quiet" {...props} />

function TargetSheet({ close }) {
  const w = useFoodWords()
  const today = todayISO()
  const year = Number(today.slice(0, 4))
  const S = useStore(s => s.S)
  const docs = useFood(s => s.docs)
  const unit = S.unit
  const [first] = useState(() => answersOf(docs, S))
  const [now] = useState(() => targetOn(docs, today))
  const [step, setStep] = useState('about')
  const [picked, setPicked] = useState(first)
  const [texts, setTexts] = useState(() => Object.fromEntries(['birthYear', 'heightCm', 'weight', 'goalWeight'].map(k => [k, w.typed(first[k])])))
  const range = rateCorridor(S.rateGoal)
  // The saved range is a choice of its own, unless it is just what one of the paces makes.
  const [saved] = useState(() => (range && range.dir !== 'hold'
    ? PACES[unit === 'lb' ? 'lb' : 'kg'][range.dir].find(x => { const r = rangeAround(range.dir, x); return range.by === 'w' && r.lo === S.rateGoal.lo && r.hi === S.rateGoal.hi }) ?? 'range' : null))
  const [speed, setSpeed] = useState(saved)
  const heading = useRef(null)
  const moved = useRef(false)
  useEffect(() => { if (moved.current) heading.current?.focus(); moved.current = true }, [step])

  const pick = change => setPicked(x => ({ ...x, ...change }))
  const text = (k, label, suffix, rest) => <Field label={label} value={texts[k]} onChange={s => setTexts(x => ({ ...x, [k]: s }))} suffix={suffix} inputMode="decimal" maxLength={7} {...rest} />
  const birthYear = parseValue(texts.birthYear), heightCm = parseAmount(texts.heightCm), weight = parseAmount(texts.weight), goalWeight = parseAmount(texts.goalWeight)
  const okYear = between(birthYear, year - 120, year) && Number.isInteger(birthYear), okHeight = between(heightCm, 90, 250)
  const okWeight = weight !== null && between(kgOf(weight, unit), 25, 400)
  const ready = picked.sex && okYear && okHeight && okWeight
  // What was half typed keeps the earlier answer: your own numbers need none of these.
  const about = { sex: picked.sex, expecting: picked.sex !== 'male' && picked.expecting, birthYear: okYear ? birthYear : first.birthYear, heightCm: okHeight ? heightCm : first.heightCm }
  const limited = isLimited(about, year)
  const goal = picked.goal
  const wrong = goal !== 'hold' && texts.goalWeight.trim() !== '' && goalWeight === null
  const side = okWeight ? problem(goal, weight, goalWeight) : null

  /** Saved on leaving the first step, so an answer that rules out suggestions counts at once. */
  const saveAbout = () => {
    saveSetup({ average: about.sex === 'average', expecting: about.expecting, ...(about.heightCm !== null && { heightCm: about.heightCm }) })
    const { sex, birthYear } = about
    if ((sex && sex !== 'average' && sex !== S.sex) || (birthYear !== null && birthYear !== S.birthYear))
      useStore.getState().update(s => { if (sex && sex !== 'average') s.sex = sex; if (birthYear !== null) s.birthYear = birthYear })
  }
  const leaveAbout = next => { saveAbout(); setStep(limited ? 'limited' : next) }
  const done = (target, ...undo) => { close(); undoToast(t('Target set: {0} kcal', w.whole(target.kcal)), together(setTarget(today, target), ...undo)) }

  const paces = goal === 'hold' || !okWeight ? [] : pacesFor(goal, weight, unit)
  const own = range && range.dir === goal && speed === 'range'
  const size = speed === 'range' || speed === null ? null : speed
  const paceFor = to => (to === 'hold' ? null : range?.dir === to ? (pacesFor(to, weight, unit).includes(saved) ? saved : 'range') : pacesFor(to, weight, unit).slice(0, 2).at(-1))
  const chooseGoal = to => { pick({ goal: to }); setSpeed(paceFor(to)) }
  const newRange = own || (goal === 'hold' && range?.dir === 'hold') ? S.rateGoal : rangeAround(goal, size ?? paces[0])
  const amount = x => `${x.toLocaleString(dateLocale(), { maximumFractionDigits: 2 })}\u00a0${unit}`

  const result = () => {
    const kg = kgOf(weight, unit)
    const p = pace(paceOf(newRange, kg, unit), kg, goal === 'hold' || goalWeight === null ? null : kgOf(goalWeight, unit))
    const s = suggest({ ...about, weightKg: kg, activity: picked.activity, trainingDays: picked.trainingDays }, p.reached ? 'hold' : goal, p.kgPerWeek, year)
    const perWeek = amount(Math.round(Math.abs(p.kgPerWeek) / kgOf(1, unit) * 100) / 100)
    const notes = [p.limited && t('Your pace is faster than we suggest, so this uses {0} a week.', perWeek), p.easing && t('You’re close to your goal weight, so the pace eases off.'),
      p.reached && t('You’ve reached your goal weight, so this target holds it.'), s.floored && t('This is the lowest we suggest, so the change may be slower.')].filter(Boolean)
    return { s, notes, change: p.kgPerWeek ? t(p.kgPerWeek < 0 ? 'Losing {0} a week' : 'Gaining {0} a week', perWeek) : null }
  }
  const useResult = target => {
    const { update } = useStore.getState()
    const { rateGoal, targetW, weightStart, weightGoals } = S
    let unweigh = null
    const forget = saveSetup({ activity: picked.activity, trainingDays: picked.trainingDays })
    update(s => {
      if (weight !== first.weight) unweigh = weighToday(s, today, weight)
      if (goal !== 'hold') setGoalWeight(s, goalWeight === null ? null : Math.round(goalWeight * 10) / 10, today)
      s.rateGoal = newRange
    })
    done(target, forget, () => update(s => { Object.assign(s, { rateGoal, targetW, weightStart }); takeBackGoals(s, weightGoals); unweigh?.(s) }))
  }

  const next = to => e => { e.preventDefault(); to() }
  const title = { about: t('About you'), activity: t('Activity'), goal: t('Goal'), result: t('Suggested target') }[step] ?? t('Your own numbers')
  const r = step === 'result' ? result() : null

  return <div className="fd-sheet fd-target kb-lift">
    <h3>{now ? t('Change target') : t('Set a target')}</h3>
    <h4 ref={heading} tabIndex={-1}>{title}</h4>

    {step === 'about' && <form className="fd-target" onSubmit={next(() => ready && leaveAbout('activity'))}>
      <Pills label={t('Sex used in the calculation')} value={picked.sex} onChange={sex => pick({ sex })}
        options={[{ id: 'female', label: t('Female') }, { id: 'male', label: t('Male') }, { id: 'average', label: t('Average of both') }]} />
      <div className="fd-three">
        {text('birthYear', t('Year of birth'), null, { inputMode: 'numeric', maxLength: 4 })}
        {text('heightCm', t('Height'), 'cm')}
        {text('weight', t('Weight'), unit)}
      </div>
      {okWeight && first.weight !== null && weight !== first.weight && <p className="fd-note">{t('The new weight is saved as today’s weigh-in.')}</p>}
      {picked.sex !== 'male' && <label className="fd-tick"><input type="checkbox" checked={picked.expecting} onChange={e => pick({ expecting: e.target.checked })} />{t('I’m pregnant or breastfeeding')}</label>}
      <div className="fd-foot">
        <button type="submit" className="fd-main" disabled={!ready}>{t('Continue')}</button>
        <Quiet onClick={() => leaveAbout('own')}>{t('Enter my own numbers')}</Quiet>
      </div>
    </form>}

    {step === 'activity' && <form className="fd-target" onSubmit={next(() => { if (own ? paces.includes(saved) : !paces.includes(speed)) setSpeed(paceFor(goal)); setStep('goal') })}>
      <Pills label={t('Most of your day')} value={picked.activity} onChange={activity => pick({ activity })}
        options={[{ id: 'sitting', label: t('Mostly sitting') }, { id: 'mixed', label: t('Mixed') }, { id: 'feet', label: t('On your feet') }]} />
      <Pills label={t('Training days a week')} value={picked.trainingDays} onChange={trainingDays => pick({ trainingDays })}
        options={[0, 1, 2, 3, 4, 5, 6, 7].map(n => ({ id: n, label: n }))} />
      <div className="fd-foot">
        <button type="submit" className="fd-main">{t('Continue')}</button>
        <Quiet onClick={() => setStep('about')}>{t('Back')}</Quiet>
      </div>
    </form>}

    {step === 'goal' && <form className="fd-target" onSubmit={next(() => !side && !wrong && setStep('result'))}>
      <Pills label={t('Your weight')} value={goal} onChange={chooseGoal}
        options={[{ id: 'lose', label: t('Lose') }, { id: 'hold', label: t('Hold') }, { id: 'gain', label: t('Gain') }]} />
      {goal !== 'hold' && <>
        <Pills label={t('Pace a week')} value={speed} onChange={setSpeed} options={[
          ...(range?.dir === goal && !paces.includes(saved) ? [{ id: 'range', label: rangeText(range, unit) }] : []),
          ...paces.map(x => ({ id: x, label: amount(x) }))]} />
        {text('goalWeight', t('Goal weight (optional)'), unit, { error: wrong ? t('Enter a number') : side === 'above' ? t('Your goal weight is above your weight now. Change your goal or your goal weight.')
          : side === 'below' ? t('Your goal weight is below your weight now. Change your goal or your goal weight.') : null })}
      </>}
      <div className="fd-foot">
        <button type="submit" className="fd-main" disabled={!!side || wrong}>{t('See my target')}</button>
        <Quiet onClick={() => setStep('activity')}>{t('Back')}</Quiet>
      </div>
    </form>}

    {r && <>
      <dl className="fd-card fd-steps fd-num">
        <div><dt>{t('Resting energy')}</dt><dd>{w.whole(r.s.resting)}</dd></div>
        <div><dt>{t('With everyday activity and training')}</dt><dd>{w.whole(r.s.burn)}</dd></div>
        {r.change && <div><dt>{r.change}</dt><dd>{r.s.change < 0 ? '−' : '+'}{w.whole(Math.abs(r.s.change))}</dd></div>}
      </dl>
      {r.notes.map(n => <p key={n} className="fd-note">{n}</p>)}
      <p className="fd-note">{t('These are estimates, not medical advice.')}</p>
      <Numbers start={r.s} onUse={useResult}><Quiet onClick={() => setStep('goal')}>{t('Back')}</Quiet></Numbers>
    </>}

    {(step === 'own' || step === 'limited') && <>
      {step === 'limited' && <p className="fd-note">{t('We don’t suggest targets if you’re under 18, pregnant or breastfeeding. You can still track food and set your own.')}</p>}
      <Numbers start={now} onUse={target => done(target)}>
        {now && <Quiet onClick={() => { close(); undoToast(t('Target removed'), setTarget(today, null)) }}>{t('Remove target')}</Quiet>}
        <Quiet onClick={() => setStep('about')}>{t('Back')}</Quiet>
      </Numbers>
    </>}
  </div>
}
export const targetSheet = () => useUI.getState().openSheet(close => <TargetSheet close={close} />)
