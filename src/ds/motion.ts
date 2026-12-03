// Local design system: the little motion the app has (DECISION.md D34). What
// shows up now and then (a side pane, a banner) arrives instead of popping
// in; what is used all day stays instant. `transform` and `opacity` only,
// under 300 ms. « Reduce motion » cuts all of it (src/app/theme.ts).
import { useEffect, useState, type AnimationEvent } from 'react'

import { keyframes } from '@linagora/twake-mui'

/** Starts fast, settles softly: what answers the user. */
export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'
/** The curve of a drawer: what slides in from an edge. */
export const EASE_DRAWER = 'cubic-bezier(0.32, 0.72, 0, 1)'

/**
 * Timing of a menu or picker opened by a click, tens of times a day: in
 * 150 ms (on `EASE_OUT`, given to its transition), out at once, so nothing
 * waits for its exit and its backdrop never takes the next click (D633).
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

/** A tool unfolds in 220 ms (`EASE_OUT`)... */
export const UNFOLD_ENTER_MS = 220
/** ...and folds in 140 ms: leaving is quicker than arriving. */
export const UNFOLD_EXIT_MS = 140
/** Margin after the exit before the timer unmounts (no `animationend` in jsdom). */
const UNFOLD_EXIT_GRACE_MS = 50

/** A pressed button sinks to 0.97 in 140 ms (`EASE_OUT`): `transform` only. */
export const PRESS_MS = 140
export const pressable = {
  transition: `transform ${String(PRESS_MS)}ms ${EASE_OUT}, background-color 150ms`,
  '&:active:not(.Mui-disabled)': { transform: 'scale(0.97)' },
  // The scale is a movement: « reduce motion » keeps the colour change only
  '@media (prefers-reduced-motion: reduce)': {
    '&:active:not(.Mui-disabled)': { transform: 'none' }
  }
} as const

const unfoldFrames = {
  hidden: { opacity: 0, maxWidth: 0, overflow: 'hidden' },
  shown: { opacity: 1, maxWidth: '800px', overflow: 'hidden' }
} as const

/**
 * Styles of a tool that unfolds sideways inside a row of icons (« Aa », the
 * Scribe): its width grows from 0 and it fades in, then it rests at its own
 * width. Closing (`data-closing="true"`, see `useUnfold`) runs the way back,
 * quicker, and keeps its end. `overflow: hidden` lives in the keyframes only,
 * so the focus rings are not clipped at rest. Only for what the user opens by
 * hand in a row that must keep its height; with « reduce motion » it is
 * simply there (and gone at once).
 */
export const unfolding = {
  whiteSpace: 'nowrap',
  flex: 'none',
  animation: `${keyframes({ from: unfoldFrames.hidden, to: unfoldFrames.shown })} ${String(UNFOLD_ENTER_MS)}ms ${EASE_OUT} backwards`,
  '&[data-closing="true"]': {
    pointerEvents: 'none',
    animation: `${keyframes({ from: unfoldFrames.shown, to: unfoldFrames.hidden })} ${String(UNFOLD_EXIT_MS)}ms ${EASE_OUT} forwards`
  },
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' }
} as const

/**
 * Keeps a tool that unfolds mounted while it folds. `isMounted` says whether
 * to render it; `props` go on its root: while it leaves, `data-closing`,
 * `aria-hidden` and `inert` (nothing to focus or click), and it unmounts on
 * `animationend`, or after the exit plus a grace when none comes. It leaves at
 * once under « reduce motion ». Opening again during the exit cancels it: the
 * same element enters again.
 *
 * Used by: FormatsSection, ScribeBar.
 */
export function useUnfold(isOpen: boolean): {
  isMounted: boolean
  props: object
} {
  const [isMounted, setMounted] = useState(isOpen)
  // Adjusted while rendering, not in an Effect: it follows `isOpen` directly
  if (isOpen && !isMounted) setMounted(true)
  const isClosing = isMounted && !isOpen
  const isInstant = isClosing && prefersReducedMotion()
  if (isInstant) setMounted(false)
  useEffect(() => {
    if (!isClosing) return undefined
    const timer = setTimeout(() => {
      setMounted(false)
    }, UNFOLD_EXIT_MS + UNFOLD_EXIT_GRACE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [isClosing])
  return {
    isMounted: isMounted && !isInstant,
    props: isClosing
      ? {
          'data-closing': 'true',
          'aria-hidden': true,
          inert: true,
          onAnimationEnd: (event: AnimationEvent<HTMLElement>) => {
            // Not the animation of a child that bubbles up
            if (event.target === event.currentTarget) setMounted(false)
          }
        }
      : {}
  }
}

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
