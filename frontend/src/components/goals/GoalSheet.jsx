// The one sheet of Goals. What is in it changes; Back leads to where it was opened from.
import { useEffect, useRef, useState } from 'react'
import { todayISO } from '../../lib/format.js'
import { findGoal } from '../../lib/goals/list.ts'
import { useGoals } from '../../lib/goals/live.ts'
import { lastReviewDay } from '../../lib/goals/rules.js'
import { t, useLang } from '../../lib/i18n.js'
import { useUI } from '../../store/useUI.js'
import { RoundButton } from '../entry-parts.jsx'
import ClosedGoals from './ClosedGoals.jsx'
import GoalDetail from './GoalDetail.jsx'
import GoalForm from './GoalForm.jsx'
import { SaveButton, useSaver } from './parts.jsx'
import ReviewFlow from './ReviewSheet.jsx'
import UpdatePanel from './UpdateSheet.jsx'
import { monthText } from './words.ts'

/** `at` is 'add', 'closed', 'review' (with a side), or with a goal's id: 'goal', 'edit', 'update', 'correct', 'drop', 'share', 'delete'. */
export const goalsSheet = start => useUI.getState().openSheet(close => <GoalsSheet start={start} close={close} />)

function Confirm({ words, label, cmd, onDone }) {
  const saver = useSaver()
  return <div className="gx-body">
    <p className="gx-plain">{words}</p>
    <SaveButton saver={saver} onClick={() => saver.save(cmd, onDone)}>{label}</SaveButton>
  </div>
}

function GoalsSheet({ start, close }) {
  useLang()
  const { world, me } = useGoals()
  const [here, go] = useState(start)
  const today = todayISO()
  const top = useRef(null)
  const shown = useRef(here)
  // Each panel starts at its heading, on screen and for a screen reader.
  useEffect(() => {
    if (shown.current === here) return
    shown.current = here
    const box = top.current?.closest('.sheet')
    if (box) box.scrollTop = 0
    if (!top.current?.contains(document.activeElement) || document.activeElement === document.body) top.current?.querySelector('h3')?.focus({ preventScroll: true })
  }, [here])
  // Signed out, or somebody else now.
  useEffect(() => { if (!world) close() }, [world, close])
  if (!world) return null

  const { at, id } = here
  const held = id ? findGoal(world, id) : null
  const back = () => go({ at: 'goal', id, from: here.from })
  const panel = (title, body, onBack) => <div className="gx-sheet" ref={top}>
    <div className="gx-head">{onBack && <RoundButton icon="chevronLeft" label={t('Back')} onClick={onBack} />}<h3 tabIndex={-1}>{title}</h3></div>
    {body}
  </div>

  if (at === 'add') return panel(t('Add a goal'), <GoalForm today={today} onDone={close} />)
  if (at === 'closed') return panel(t('Finished and dropped'), <ClosedGoals world={world} today={today} onOpen={goal => go({ at: 'goal', id: goal, from: 'closed' })} />)
  if (at === 'review') return panel(t('{0} review', monthText(lastReviewDay(today))), <ReviewFlow side={here.side} today={today} close={close} />)
  if (!held) return panel(t('Goals'), <p className="gx-plain">{t('This goal is no longer here. Somebody may have deleted it.')}</p>)
  const { name } = held.doc
  switch (at) {
    case 'edit': return panel(t('Edit goal'), <GoalForm held={held} today={today} onDone={back} />, back)
    case 'update': return panel(name, <UpdatePanel held={held} today={today} onDone={back} />, back)
    case 'correct': {
      const wrong = held.doc.updates.find(u => u.id === here.update && !u.removed)
      return panel(t('Change an update'), wrong ? <UpdatePanel held={held} wrong={wrong} today={today} onDone={back} /> : <p className="gx-plain">{t('Nothing here anymore.')}</p>, back)
    }
    case 'drop': return panel(t('Drop {0}?', name), <Confirm label={t('Drop')} cmd={{ do: 'state', goal: id, state: 'dropped' }} onDone={close}
      words={t('It leaves your list and reviews. Its history stays, and you can reopen it.')} />, back)
    case 'share': return panel(t('Share {0}?', name), <Confirm label={t('Share')} cmd={{ do: 'share', goal: id }} onDone={back}
      words={t('The other person will see why it matters, its numbers and steps, and its whole history. Your notes from private reviews stay private. A shared goal cannot be made private again.')} />, back)
    case 'delete': return panel(t('Delete {0}?', name), <Confirm label={t('Delete')} cmd={{ do: 'delete', goal: id }} onDone={close}
      words={world.reviews.some(r => r.doc.items.some(i => i.goalId === id))
        ? t('You can restore it for 30 days. After that it is gone, from your past reviews too.')
        : t('You can restore it for 30 days. After that it is gone.')} />, back)
    default: return panel(name, <GoalDetail held={held} world={world} me={me} today={today} go={to => go({ ...to, from: here.from })} onClosed={close} />,
      here.from === 'closed' ? () => go({ at: 'closed' }) : undefined)
  }
}
