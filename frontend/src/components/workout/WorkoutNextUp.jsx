import { t } from '../../lib/i18n.js'
import Icon from '../Icon.jsx'
import { Thumb } from '../Media.jsx'

// What comes after this exercise, as one quiet row: the next unit in the session's order. A superset
// is named by its members together. Tapping it goes there (the caller's navigateUnit), nothing else;
// the final unit has no row.
//
//   names   [{ text, cls, ex }] — the next unit's exercises: name, its casing class, and whose picture to show
export default function WorkoutNextUp({ names, onGo }) {
  if (!names?.length) return null
  return <button type="button" className="wk-next" onClick={onGo}>
    <span className="wk-next-p" aria-hidden="true">{names.slice(0, 2).map((n, i) => n.ex && <Thumb key={i} ex={n.ex} />)}</span>
    <span className="wk-next-t">{t('Next: {0}', names.map(n => n.text).join(' + '))}</span>
    <Icon name="chevronRight" />
  </button>
}
