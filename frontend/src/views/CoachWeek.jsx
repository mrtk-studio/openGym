// The Coach tab without an AI: last week's food, weight and training side by side, and one
// suggestion at most (lib/coach-week.ts). It suggests, never decides.
import { useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import ScreenHeader from '../components/ScreenHeader.jsx'
import { proteinSheet } from '../components/food/FoodSheets.jsx'
import { undoToast } from '../components/entry-parts.jsx'
import { useFoodWords, valueName } from '../components/food/parts.jsx'
import TodayRow from '../components/today/TodayRow.jsx'
import { FULL_DAYS, soFar, weekReview } from '../lib/coach-week.ts'
import { RATE_MIN_WEIGHINS } from '../lib/bodyweight.js'
import { EXIDX } from '../lib/exercises.js'
import { food, useFood } from '../lib/food/live.ts'
import { decide, decideReview, together } from '../lib/food/log.ts'
import { fmtDate, fmtNum, todayISO } from '../lib/format.js'
import { exerciseNameFor, t, tn } from '../lib/i18n.js'
import { isOn } from '../lib/modules.js'
import { useM1Canvas } from '../lib/use-m1-canvas.js'
import { useStore } from '../store/useStore.js'
import '../components/today/today.css'
import './coach-week.css'

const nameOf = id => { const n = exerciseNameFor(EXIDX[id]); return n.charAt(0).toUpperCase() + n.slice(1) }
/** Two by name, so the suggestion below stays in sight. */
const list = lifts => lifts.slice(0, 2).map(l => nameOf(l.id)).join(', ') + (lifts.length > 2 ? ` +${lifts.length - 2}` : '')

const paceText = ({ status }) => status === 'in' ? t('As planned')
  : status === 'fast' ? t('Faster than planned')
    : status === 'slow' ? t('Slower than planned')
      : status === 'off' ? t('Drifting') : null

function weightText(perWeek, unit) {
  const n = Math.round(Math.abs(perWeek) * 10) / 10
  const by = `${fmtNum(n)}\u00a0${unit}`
  return !n ? t('Steady') : perWeek < 0 ? t('Down {0} a week', by) : t('Up {0} a week', by)
}

export default function CoachWeek() {
  useM1Canvas()
  const nav = useNavigate()
  const w = useFoodWords()
  const S = useStore(s => s.S)
  const { ready, docs } = useFood()
  useEffect(() => { void food.flush() }, [])
  const today = todayISO()
  const r = useMemo(() => weekReview(docs, S, today), [docs, S, today])
  const now = useMemo(() => (r.empty ? soFar(docs, S, today) : null), [r, docs, S, today])
  if (!ready) return null
  const foodOn = isOn(S, 'food'), bodyOn = isOn(S, 'body')

  if (now) return <div className="narrow m1v cw">
    <ScreenHeader title={t('Coach')} />
    <p className="cw-lead">{r.first ? t('Your first review comes on {0}.', fmtDate(now.next, true)) : t('Too little was logged last week to review. The next one comes on {0}.', fmtDate(now.next, true))}</p>
    <p className="cw-text">{t('Each week it looks at your food, weight and training together and suggests one thing at most.')}</p>
    <h2>{t('This week so far')}</h2>
    {foodOn && <TodayRow label={t('Food')} value={t('{0} of {1} full days', now.food.days, FULL_DAYS)} onClick={() => nav('/food')} />}
    {bodyOn && <TodayRow label={t('Weight')} value={t('{0} of {1} weigh-ins', Math.min(now.weighIns, RATE_MIN_WEIGHINS), RATE_MIN_WEIGHINS)} onClick={() => nav('/stats')} />}
    <TodayRow label={t('Training')} value={tn('{0} workout', '{0} workouts', now.training.done)} onClick={() => nav('/plan')} />
    <About />
  </div>

  const { training } = r
  const by = state => training.lifts.filter(l => l.state === state)
  const need = [
    foodOn && r.food.days < FULL_DAYS && t('{0} full days of food', FULL_DAYS),
    bodyOn && !r.weight && t('{0} weigh-ins over at least 10 days', RATE_MIN_WEIGHINS),
  ].filter(Boolean)
  return <div className="narrow m1v cw">
    <ScreenHeader title={t('Coach')} sub={t('Last week, {0} to {1}', fmtDate(r.from), fmtDate(r.to))} />
    <section aria-label={t('Last week')}>
      {bodyOn && <TodayRow label={t('Weight')} value={r.weight ? weightText(r.weight.perWeek, S.unit) : t('Not enough weigh-ins')} sub={r.weight && paceText(r.weight)} onClick={() => nav('/stats')} />}
      {foodOn && <TodayRow label={t('Food')} onClick={() => nav('/food')}
        value={r.food.kcal === null ? tn('{0} full day', '{0} full days', r.food.days) : t('{0} a day', w.against('kcal', { value: r.food.kcal }, r.food.target?.kcal))}
        sub={r.food.protein !== null && `${valueName('protein')} ${w.against('protein', { value: r.food.protein }, r.food.target?.protein)}`} />}
      <TodayRow label={t('Training')} onClick={() => nav('/plan')}
        value={training.of ? t('{0} of {1} workouts', training.done, training.of) : tn('{0} workout', '{0} workouts', training.done)} />
      {by('up').length > 0 && <TodayRow label={t('New best')} value={list(by('up'))} />}
      {by('down').length > 0 && <TodayRow label={t('Lower than usual')} value={list(by('down'))} />}
      {by('stuck').length > 0 && <TodayRow label={t('No new best lately')} value={list(by('stuck'))} />}
    </section>

    {r.tip ? <Suggestion r={r} w={w} nav={nav} today={today} />
      : <section className="cw-tip">
        <h2>{r.decided ? t('Done for this week') : r.good ? t('Everything is on track') : t('No suggestion this week')}</h2>
        <p className="cw-text">{r.decided ? t('The next review comes on {0}.', fmtDate(soFar(docs, S, today).next, true))
          : r.wait ? t('Your target changed not long ago. Give your weight a week or two to follow.')
          : r.off ? t('Your weight is off the planned pace. The food check-in suggests a new target once it has enough to go on.')
          : r.good ? t('Change nothing. What you do now is working.')
            : need.length ? t('To say more, it needs {0}.', need.join(t(' and '))) : t('Nothing stands out enough to change something.')}</p>
      </section>}
    {r.tip && need.length > 0 && <p className="cw-small">{t('To say more, it needs {0}.', need.join(t(' and ')))}</p>}
    <About />
  </div>
}

const About = () => <p className="cw-small">{t('Worked out on your device with fixed rules, not AI. Not medical advice.')}</p>

const LIFT = {
  lighter: name => [t('Go lighter on {0} next time', name), t('Your plan already lowers the weight. Use it, then build back up.')],
  heavier: name => [t('Try a step up on {0}', name), t('You did every rep, so try the next step in your plan.')],
  change: name => [t('Change something on {0}', name), t('Try another rep range, or swap it for a similar exercise for a few weeks.')],
}

/** The words of a suggestion: what to do, and why. */
function words(tip, w, perWeek) {
  if (tip.kind === 'protein') return [t('Get closer to your protein target'), t('You averaged {0} a day under it.', w.value('protein', tip.under)) + ' '
    + (tip.dir === 'lose' ? t('Protein helps you keep muscle while you lose weight.') : tip.dir === 'gain' ? t('Protein helps you build muscle.') : t('Protein helps you recover and keep muscle.'))]
  if (tip.kind === 'lift') {
    const [title, advice] = LIFT[tip.next](nameOf(tip.ex))
    return [title, (tip.onTrack ? t('Food and weight are as planned, so look at the lift itself.') + ' ' : '')
    + t('No new best in {0} sessions.', tip.since) + ' ' + advice]
  }
  const why = tip.dir === 'hold' ? t('Your weight is drifting from where you want to hold it.')
    : tip.dir === 'gain' ? (tip.need === 'more' ? t('You want to gain, but your weight is not going up as planned.') : t('You are gaining faster than planned.'))
      : tip.need === 'less' ? (perWeek > -0.05 ? t('You want to lose, but your weight is not going down.') : t('You are losing slower than planned.'))
        : tip.dropped > 1 ? t('You are losing faster than planned and {0} lifts have dropped. The two may be linked.', tip.dropped) : t('You are losing faster than planned.')
  return tip.kind === 'closer'
    ? [t('Eat closer to your target'), why + ' ' + t('You averaged {0} a day and your target is {1}.', w.value('kcal', tip.kcal), w.value('kcal', tip.target))]
    : [tip.need === 'more' ? t('Eat a bit more') : t('Eat a bit less'), why + ' ' + t('Your target would go from {0} to {1}.', w.whole(tip.from), w.value('kcal', tip.to.kcal))]
}

function Suggestion({ r, w, nav, today }) {
  const { tip } = r
  const [title, text] = words(tip, w, r.weight?.perWeek)
  const done = status => decideReview(r.from, tip.id, status)
  // The same change would come up again as the food check-in: one no is enough.
  const skip = () => undoToast(t('Skipped until next week'), tip.kind === 'target' ? together(decide(today, 'skipped', tip.burn, null), done('skipped')) : done('skipped'))
  const use = () => undoToast(t('Target set: {0} kcal', w.whole(tip.to.kcal)), together(decide(today, 'used', tip.burn, tip.to), done('used')))
  return <section className="cw-tip">
    <p className="cw-small">{t('Suggestion')}</p>
    <h2>{title}</h2>
    <p className="cw-text">{text}</p>
    <div className="fd-pills">
      {tip.kind === 'target' && <button type="button" className="fd-pill on" onClick={use}>{t('Use {0}', w.whole(tip.to.kcal))}</button>}
      {tip.kind === 'closer' && <button type="button" className="fd-pill on" onClick={() => nav('/food')}>{t('Open food')}</button>}
      {tip.kind === 'protein' && <button type="button" className="fd-pill on" onClick={proteinSheet}>{t('High-protein foods you eat')}</button>}
      {tip.kind === 'lift' && <button type="button" className="fd-pill on" onClick={() => nav('/plan/r/' + tip.routine)}>{t('Open in plan')}</button>}
      <button type="button" className="fd-pill" onClick={skip}>{t('Skip')}</button>
    </div>
  </section>
}
