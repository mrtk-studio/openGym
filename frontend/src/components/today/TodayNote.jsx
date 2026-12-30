import Icon from '../Icon.jsx'

// Today's one short note (lib/today-note.js), under a heading of its own like Progress: what the
// session does differently, a lift that keeps rising, or a Coach result waiting. Presentation
// only. The link is there only when there is somewhere to go.
export default function TodayNote({ note, onOpen }) {
  return <section className="m1-note">
    <h2 className="m1-sec">{note.title}</h2>
    <div className="m1-tile">
      <p>{note.text}</p>
      {note.to && <button type="button" className="m1-note-go" onClick={() => onOpen(note.to)}>{note.cta}<Icon name="chevronRight" /></button>}
    </div>
  </section>
}
