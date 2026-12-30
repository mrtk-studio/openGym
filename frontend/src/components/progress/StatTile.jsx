// One number: what it is, the number with its unit set smaller, a quiet line under it. A button
// when there is more behind it.
//   text   the value as written ("11 workouts", "2.9 RIR", "–"): its first number is set large
export default function StatTile({ label, text, note, onClick }) {
  const m = String(text).match(/^(\D*?)([−-]?[\d.,٠-٩٫٬]*[\d٠-٩])(.*)$/s)
  const Tag = onClick ? 'button' : 'div'
  return <Tag className="m1-tile m1-stat" {...(onClick ? { type: 'button', onClick } : {})}>
    <span className="m1-kicker">{label}</span>
    <span className="m1-stat-v">{m ? <>{m[1] && <small>{m[1]}</small>}{m[2]}{m[3] && <small>{m[3]}</small>}</> : text}</span>
    {note && <span className="m1-tile-note">{note}</span>}
  </Tag>
}
