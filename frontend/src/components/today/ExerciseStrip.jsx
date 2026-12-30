import { Thumb } from '../Media.jsx'
import { t, exerciseNameFor, exerciseNameClass } from '../../lib/i18n.js'
import { exOr } from '../../lib/exercises.js'
import { setsRepsOf } from '../../lib/history.js'

// Today's exercises as pictures you swipe through, so the session can be seen before it starts.
// Tapping one opens its details. Presentation only: the configs are the effective routines' own
// (views/Home.jsx), in the order the session runs them.
//
//   exercises   [{ id, sets, reps… }]   onOpen(ex)
export default function ExerciseStrip({ exercises, onOpen }) {
  if (!exercises?.length) return null
  return <ul className="m1-strip" aria-label={t('Exercises')}>
    {exercises.map((cfg, i) => {
      const ex = exOr(cfg.id)
      return <li key={i}>
        <button type="button" onClick={() => onOpen(ex)}>
          <Thumb ex={ex} />
          <span className={'m1-strip-n ' + exerciseNameClass(ex)}>{exerciseNameFor(ex)}</span>
          <span className="m1-strip-s"><bdi>{setsRepsOf(cfg)}</bdi></span>
        </button>
      </li>
    })}
  </ul>
}
