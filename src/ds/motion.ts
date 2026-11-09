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
 * Timing of a menu or picker opened by a click, tens of times a day: in
 * 150 ms (on `EASE_OUT`, given to its transition), out at once, so nothing
 * waits for its exit and its backdrop never takes the next click (Dxxx).
 * Opened by a right click or the keyboard, a menu takes 0: it is just there.
 */
export const MENU_TIMEOUT = { enter: 150, exit: 0 }

/**
 * What unfolds (a space, a section, a role), spread on a MUI `Collapse`:
 * 200 ms on `EASE_OUT`, as everything that unfolds (D34).
 */
export const UNFOLD = { timeout: 200, easing: EASE_OUT }

/** The chevron that announces a fold turns with it, same time, same curve. */
export const CHEVRON_TURN = {
  '& svg': { transition: `transform ${String(UNFOLD.timeout)}ms ${EASE_OUT}` }
}

/**
 * Whether the system asks for reduced motion. Read where a script asks for
 * motion the CSS of the theme cannot stop (a smooth `scrollBy`, a GIF that
 * plays); false without `matchMedia` (jsdom).
 */
export function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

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
