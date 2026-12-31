// Goals on Today: the nearest shared ones, and the review when it is due. Nothing private is hinted at.
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { todayISO } from '../../lib/format.js'
import { forToday, reviewForToday } from '../../lib/goals/list.ts'
import { goals, useGoals } from '../../lib/goals/live.ts'
import { t, useLang } from '../../lib/i18n.js'
import { setCardState } from '../../lib/page-layout.js'
import { useStore } from '../../store/useStore.js'
import { RoundButton, undoToast } from '../entry-parts.jsx'
import Icon from '../Icon.jsx'
import { goalsSheet } from './GoalSheet.jsx'
import { GoalLine, Pill } from './parts.jsx'

const show = state => useStore.getState().update(s => { setCardState(s, 'home', 'goals', state) })

export default function GoalsCard() {
  useLang()
  const nav = useNavigate()
  const { world, offline, opened } = useGoals()
  useEffect(() => { void goals.look() }, [])
  // Nothing yet, on a new device: the way in appears once it is known what to say.
  if (!world && !offline) return null
  const today = todayISO()
  const shown = world ? forToday(world) : []
  const open = () => nav('/goals')

  if (!shown.length) {
    const first = !!world && !world.goals.length && !opened
    return <div className="m1-group"><div className="fd-intro">
      <button type="button" className="m1-row" onClick={open}><span className="m1-row-t">{first ? t('Set a goal') : t('Goals')}</span><Icon name="chevronRight" className="chev" /></button>
      {first && <RoundButton icon="xmark" label={t('Hide goals from Today')} className="bare"
        onClick={() => { show('hidden'); undoToast(t('Hidden. Customize brings it back.'), () => show('shown')) }} />}
    </div></div>
  }
  const review = reviewForToday(world, today)
  return <section className="m1-tile gl-today" aria-label={t('Goals')}>
    <h2><button type="button" className="gl-open" onClick={open}>{t('Goals')}<Icon name="chevronRight" className="chev" /></button></h2>
    {shown.slice(0, 3).map(g => <GoalLine key={g.id} goal={g} today={today} onOpen={id => goalsSheet({ at: 'goal', id })} />)}
    {review && <div className="gl-due">
      <p>{t('Monthly review is due')}</p>
      <Pill tone="strong" aria-label={t('Start the review')} onClick={() => goalsSheet({ at: 'review', side: review })}>{t('Start')}</Pill>
    </div>}
  </section>
}
