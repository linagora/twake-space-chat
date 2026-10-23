// Local design system: the little motion the app has (DECISION.md D34). What
// shows up now and then (a side pane, a banner) arrives instead of popping
// in; what is used all day stays instant. `transform` and `opacity` only,
// under 300 ms. « Reduce motion » cuts all of it (src/app/theme.ts).
import { useState } from 'react'

import { keyframes } from '@linagora/twake-mui'

/** Starts fast, settles softly: what answers the user. */
export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'
/** The curve of a drawer: what slides in from an edge. */
export const EASE_DRAWER = 'cubic-bezier(0.32, 0.72, 0, 1)'

/**
 * Styles of an element that arrives from `transform`, faded, when it is
 * drawn. It leaves at once: nothing here waits for an exit.
 *
 * `backwards`, never `both`: an animation that keeps filling its transform
 * after it ends makes the element the box of every `position: fixed` inside
 * it, so a video enlarged in a thread window stayed caught in that window.
 */
export const arriving = (
  transform: string,
  ms: number,
  ease: string = EASE_OUT
): object => ({
  animation: `${keyframes({ from: { opacity: 0, transform } })} ${String(ms)}ms ${ease} backwards`
})

/**
 * Whether `value` changed since the element was drawn: a change of state
 * arrives, the element drawn with its room (or scrolled back into view)
 * does not move.
 */
export function useHasChanged(value: unknown): boolean {
  const [first] = useState(value)
  const [hasChanged, setHasChanged] = useState(false)
  if (!hasChanged && value !== first) setHasChanged(true)
  return hasChanged
}
