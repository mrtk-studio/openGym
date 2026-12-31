// Every goal in one place (docs/FORK_ARCHITECTURE.md, "Goals"). Opened from Today.
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import { goalsSheet } from '../components/goals/GoalSheet.jsx'
import { GoalLine, Pill } from '../components/goals/parts.jsx'
import { weekdayText } from '../components/goals/words.ts'
import { fmtChatTimestamp, todayISO } from '../lib/format.js'
import { closed, listed } from '../lib/goals/list.ts'
import { goals, useGoals } from '../lib/goals/live.ts'
import { nextReviewDay, reviewDue } from '../lib/goals/rules.js'
import { t, useLang } from '../lib/i18n.js'
import { useM1Canvas } from '../lib/use-m1-canvas.js'

function Group({ title, note, rows, today }) {
  if (!rows.length) return null
  return <section className="m1-tile" aria-label={title}>
    <h2>{title}{note && <small>{note}</small>}</h2>
    {rows.map(g => <GoalLine key={g.id} goal={g} today={today} onOpen={id => goalsSheet({ at: 'goal', id })} />)}
  </section>
}

export default function Goals() {
  useM1Canvas()
  useLang()
  const nav = useNavigate()
  const { world, offline, asOf } = useGoals()
  useEffect(() => { void goals.look(); goals.opened() }, [])
  const today = todayISO()
  const ours = world ? listed(world, 'ours') : [], mine = world ? listed(world, 'mine') : []
  const add = () => goalsSheet({ at: 'add' })
  const sides = [['ours', ours], ['mine', mine]].filter(([, rows]) => rows.some(g => g.doc.state === 'active')).map(([side]) => side)
  const empty = !ours.length && !mine.length

  return <div className="narrow m1v gx-page">
    <div className="fd-hdr">
      <button className="iconbtn" data-back="/home" onClick={() => nav('/home')} aria-label={t('Today')}><Icon name="chevronLeft" /></button>
      <h1>{t('Goals')}</h1>
      {!empty && <Pill onClick={add}><Icon name="plus" />{t('Add')}</Pill>}
    </div>

    {!world && offline && <section className="m1-tile gx-first">
      <h2>{t('Goals could not be loaded')}</h2>
      <p>{t('They need a connection the first time on this device.')}</p>
      <Pill onClick={() => goals.look(true)}>{t('Try again')}</Pill>
    </section>}
    {world && <>
      {offline && <p className="m1-tile gx-text" role="status">{t('No connection. This copy is from {0}', fmtChatTimestamp(asOf))}</p>}
      {empty && <section className="m1-tile gx-first">
        <h2>{t('What do you want to reach?')}</h2>
        <p>{world.household
          ? t('Pay something down, put money aside, or finish something. Set it for both of you or only for yourself, then look at it together once a month.')
          : t('Pay something down, put money aside, or finish something. Then look at it once a month.')}</p>
        <button type="button" className="fd-main" onClick={add}>{t('Add a goal')}</button>
      </section>}
      {sides.filter(side => reviewDue(world, side, today)).map(side => {
        const label = side === 'ours' ? t('Shared review') : t('Your review')
        return <section key={side} className="m1-tile gx-due" aria-label={label}>
          <div><h2>{label}</h2><p>{t('Due now, about 10 minutes')}</p></div>
          <Pill tone={side === 'ours' ? 'main' : 'strong'} aria-label={side === 'ours' ? t('Start shared review') : t('Start your review')}
            onClick={() => goalsSheet({ at: 'review', side })}>{t('Start')}</Pill>
        </section>
      })}
      <Group title={t('Ours')} rows={ours} today={today} />
      <Group title={t('Just me')} note={t('Only you see these')} rows={mine} today={today} />
      {sides.length > 0 && <section className="m1-tile" aria-label={t('Next reviews')}>
        <h2>{t('Next reviews')}</h2>
        <dl className="gx-next">{sides.map(side => <div key={side}><dt>{side === 'ours' ? t('Ours') : t('Just me')}</dt><dd>{weekdayText(nextReviewDay(today))}</dd></div>)}</dl>
      </section>}
      {closed(world).length > 0 && <div className="m1-tile gx-links">
        <button type="button" className="gx-open" onClick={() => goalsSheet({ at: 'closed' })}>{t('Finished and dropped')}<Icon name="chevronRight" className="chev" /></button>
      </div>}
    </>}
  </div>
}
