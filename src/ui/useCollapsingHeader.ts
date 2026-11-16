import { useRef, useState, type FocusEvent } from 'react'

import { useMediaQuery, useTheme } from '@linagora/twake-mui'

/** Scroll moves under this many px are jitter and change nothing. */
const JITTER = 5

/**
 * Folds a header when a list scrolls down and brings it back when it scrolls
 * up, on a phone (below 769 px) only.
 *
 * It keeps the last `scrollTop` in a ref (no render per scroll event) and
 * sets one boolean when the direction changes. The header never folds while
 * `locked` (a search is typed) or while something inside it has the focus
 * in the search field (the phone keyboard is open).
 *
 * Used by: RoomList.
 */
export function useCollapsingHeader(locked: boolean): {
  collapsed: boolean
  onScroll: (scrollTop: number) => void
  focusProps: {
    onFocus: (event: FocusEvent<HTMLElement>) => void
    onBlur: (event: FocusEvent<HTMLElement>) => void
  }
} {
  const isPhone = useMediaQuery(useTheme().breakpoints.down('md'))
  const [isHidden, setIsHidden] = useState(false)
  const [hasFocus, setHasFocus] = useState(false)
  const last = useRef(0)

  const onScroll = (top: number): void => {
    const delta = top - last.current
    if (top <= JITTER) setIsHidden(false)
    else if (delta >= JITTER) setIsHidden(true)
    else if (delta <= -JITTER) setIsHidden(false)
    else return // jitter: keep the reference point
    last.current = top
  }

  return {
    collapsed: isPhone && isHidden && !locked && !hasFocus,
    onScroll,
    focusProps: {
      // Every focus received decides again: only the search field opens the
      // phone keyboard, so a chip or the bell (even right after the field)
      // leaves the header free to fold
      onFocus: event => {
        setHasFocus(
          event.target instanceof HTMLInputElement ||
            event.target instanceof HTMLTextAreaElement
        )
      },
      // Focus leaving the header releases the guard; focus moving inside it
      // is settled by the next onFocus
      onBlur: event => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setHasFocus(false)
      }
    }
  }
}
