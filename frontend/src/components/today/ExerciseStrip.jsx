import { useEffect, useRef } from 'react'
import { Thumb } from '../Media.jsx'
import { t, exerciseNameFor, exerciseNameClass } from '../../lib/i18n.js'
import { exOr } from '../../lib/exercises.js'
import { setsRepsOf } from '../../lib/history.js'

// Today's exercises as pictures you swipe through, so the session can be seen before it starts and
// while it runs. Tapping one opens its details. Presentation only: the configs are the effective
// routines' own or the open session's (views/Home.jsx), in the order the session runs them.
//
//   exercises   [{ id, sets, reps… }]   onOpen(ex)
//   current     index of the exercise you are on; it says Now, and the strip opens at it
export default function ExerciseStrip({ exercises, current = -1, onOpen }) {
  const list = useRef(null)
  useEffect(() => {
    const el = list.current, li = el?.children[current]
    if (!li || current < 1) return
    // Measured, not scrollIntoView, which would move the page as well; the sign follows the text direction.
    const a = el.getBoundingClientRect(), b = li.getBoundingClientRect()
    const pad = parseFloat(getComputedStyle(el).paddingInlineStart) || 0
    el.scrollLeft += getComputedStyle(el).direction === 'rtl' ? b.right - a.right + pad : b.left - a.left - pad
  }, [current, exercises?.length])
  if (!exercises?.length) return null
  return <ul className="m1-strip" aria-label={t('Exercises')} ref={list}>
    {exercises.map((cfg, i) => {
      const ex = exOr(cfg.id), now = i === current
      return <li key={i} className={now ? 'now' : undefined} aria-current={now ? 'step' : undefined}>
        <button type="button" onClick={() => onOpen(ex)}>
          <Thumb ex={ex} />
          <span className={'m1-strip-n ' + exerciseNameClass(ex)}>{exerciseNameFor(ex)}</span>
          <span className="m1-strip-s">{now ? t('Now') : <bdi>{setsRepsOf(cfg)}</bdi>}</span>
        </button>
      </li>
    })}
  </ul>
}
