import { Thumb } from './Media.jsx'
import { exOr } from '../lib/exercises.js'

// The first few exercises of a routine as small pictures. Decoration next to its name, so it is
// hidden from a screen reader; whatever it sits in is the thing you tap.
export default function ExercisePics({ exercises, max = 3, className = 'm1-thumbs' }) {
  const shown = (exercises || []).slice(0, max)
  if (!shown.length) return null
  return <span className={className} aria-hidden="true">{shown.map((cfg, i) => <Thumb key={i} ex={exOr(cfg.id)} />)}</span>
}
