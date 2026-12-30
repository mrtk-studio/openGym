import Icon from './Icon.jsx'
import { Button } from './ui.jsx'

/** The one short note under Home's week card (lib/today-note.js). Nothing to say, no card. */
export default function TodayNote({ note, onOpen }) {
  if (!note) return null
  const coach = note.source === 'coach'
  return <div className="card today-note">
    <div className="row" style={{ gap: 9, alignItems: 'flex-start' }}>
      <span className="lrow-i" style={{ background: coach ? 'var(--acc)' : 'var(--blue)' }}><Icon name={coach ? 'sparkles' : 'lightbulb'} /></span>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="lbl2">{note.title}</div>
        <div>{note.text}</div>
      </div>
      {note.to && <Button size="sm" variant="tinted" onClick={() => onOpen(note.to)}>{note.cta}</Button>}
    </div>
  </div>
}
