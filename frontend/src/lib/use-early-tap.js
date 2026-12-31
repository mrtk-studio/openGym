import { useLayoutEffect, useRef } from 'react'

/** How long a control that changed in place ignores taps, so a double tap does one thing. */
export const EARLY_TAP_MS = 400

/**
 * An onClickCapture handler that drops a tap landing just after `shown` changed under the finger.
 * @param {string | number | null} shown  what the control is about right now
 */
export function useEarlyTap(shown) {
  const last = useRef(shown), changedAt = useRef(-Infinity)
  useLayoutEffect(() => {
    if (last.current === shown) return
    last.current = shown
    changedAt.current = performance.now()
  }, [shown])
  return e => {
    if (performance.now() - changedAt.current >= EARLY_TAP_MS) return
    e.stopPropagation()
    e.preventDefault()
  }
}
