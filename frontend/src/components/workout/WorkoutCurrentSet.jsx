import { t } from '../../lib/i18n.js'

// Which set is actionable now, under the exercise's name (Cards): the muscle it works on one side,
// the set on the other, and one segment per work set below. Read-only: the view comes from
// lib/workout-current.js currentSetView, i.e. nextOpenSet — never from Focus's own pointer, and
// nothing here writes the workout.
//
//   view    currentSetView(...)   name   the exercise the open row belongs to (resolved by the caller)
//   muscle  what it works         marks  how much of each work set is done, 0..1
// When the marked exercise is finished and the open row is in another one, the line says the shown
// exercise is done and names where the work is, instead of implying a set that is not on this card.
const SEGMENTS_MAX = 12

export default function WorkoutCurrentSet({ view, name, muscle, marks = [] }) {
  if (!view) return null
  const here = view.kind === 'here'
  const { label, side } = view
  const text = !here ? t('All sets done') : label.warmup ? t('Warm-up') : label.cardio ? t('Cardio') : t('Set {0} of {1}', label.no, label.of)
  return <div className={'m1-cur' + (here ? '' : ' done')} data-kind={view.kind}>
    <div className="m1-cur-line">
      <span className="m1-cur-muscle">{muscle}</span>
      <span className="m1-cur-val">{text}{here && side && <span className="m1-cur-side"> · {side === 'L' ? t('Left') : t('Right')}</span>}</span>
    </div>
    {marks.length > 0 && marks.length <= SEGMENTS_MAX && <div className="m1-seg" aria-hidden="true">
      {marks.map((m, i) => <i key={i}><b style={{ width: Math.round(m * 100) + '%' }} /></i>)}
    </div>}
    {view.kind === 'elsewhere' && name && <span className="m1-cur-sub">{t('Next: {0}', name)}</span>}
  </div>
}
