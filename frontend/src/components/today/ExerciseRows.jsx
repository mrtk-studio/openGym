import { useEffect, useRef, useState } from 'react'
import { Thumb } from '../Media.jsx'
import { t, exerciseNameFor, exerciseNameClass } from '../../lib/i18n.js'
import { tnf } from '../../lib/i18n-core.js'
import { exOr } from '../../lib/exercises.js'
import { modeOf, repsOf, setsRepsOf } from '../../lib/history.js'
import { isPyramid } from '../../lib/pyramid.js'

const SHORT = 4

/** "4 sets of 8", in words where words are short; a time, a distance or a pyramid keeps "3 × 0:45". */
export function setsText(cfg) {
  if (modeOf(cfg) !== 'reps' || isPyramid(cfg)) return setsRepsOf(cfg)
  const n = cfg.sets || 1, most = Math.max(n, cfg.setsMax || 0)
  return tnf('{0} set of {1}', '{0} sets of {1}', most, most > n ? `${n}–${most}` : String(n), repsOf(cfg))
}

// The workout as plain rows, the way you will do it. The first four, and the rest open in place;
// the exercise you are on is never among the hidden ones. A tap opens an exercise's details.
export default function ExerciseRows({ exercises, current = -1, onOpen }) {
  const [open, setOpen] = useState(false)
  const list = useRef(null)
  const moved = useRef(false)
  useEffect(() => {
    if (!open || moved.current) return
    moved.current = true
    list.current?.querySelectorAll('li button')[SHORT]?.focus({ preventScroll: true })
  }, [open])
  if (!exercises?.length) return null
  // One more row takes no more room than the button that would hide it.
  const all = open || current >= SHORT || exercises.length <= SHORT + 1
  const shown = all ? exercises : exercises.slice(0, SHORT)
  return <>
    <ul className="td-ex" aria-label={t('Exercises')} ref={list}>
      {shown.map((cfg, i) => {
        const ex = exOr(cfg.id), now = i === current
        return <li key={i} className={now ? 'now' : undefined} aria-current={now ? 'step' : undefined}>
          <button type="button" className="td-row" onClick={() => onOpen(ex)}>
            <Thumb ex={ex} />
            <span className="td-ex-t">
              <span className={exerciseNameClass(ex)}>{exerciseNameFor(ex)}</span>
              <span className="td-ex-s">{now ? t('Now') : <bdi>{setsText(cfg)}</bdi>}</span>
            </span>
          </button>
        </li>
      })}
    </ul>
    {!all && <button type="button" className="td-row td-more" onClick={() => setOpen(true)}>{t('Show all {0} exercises', String(exercises.length))}</button>}
  </>
}
