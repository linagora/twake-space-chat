import { useRef, useState, type FocusEvent, type RefObject } from 'react'

import { useMediaQuery, useTheme } from '@linagora/twake-mui'

/** Scroll moves under this many px are jitter and change nothing. */
const JITTER = 5

/**
 * What a scroll move decides: `true` fold, `false` show, `null` change
 * nothing (jitter, or a move down still over the header's own slot, which
 * would leave an empty band if folded; the reference point stays).
 */
function nextHidden(top: number, last: number, height = 0): boolean | null {
  const delta = top - last
  if (top <= JITTER || delta <= -JITTER) return false
  if (delta >= JITTER && top >= height) return true
  return null
}

/**
 * iOS rubber-bands at the end of the list: scrollTop goes past its maximum,
 * then falls back to it, which looks like a finger going up. A fall that
 * stays at or past the end is that rebound: it changes nothing.
 */
function isRebound(
  top: number,
  last: number,
  scroller: HTMLElement | null | undefined
): boolean {
  const end = scroller ? scroller.scrollHeight - scroller.clientHeight : 0
  return end > 0 && top > JITTER && top >= end && top < last
}

/** Only a text field opens the phone keyboard. */
function isTextField(target: EventTarget): boolean {
  return (
    target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
  )
}

/**
 * Folds a header when a list scrolls down and brings it back when it scrolls
 * up, on a phone (below 769 px) only.
 *
 * It keeps the last `scrollTop` in a ref (no render per scroll event) and
 * sets one boolean when the direction changes. It folds only once the list
 * has scrolled past the header's height (`headerRef`), so no empty band
 * shows. It never folds while `locked` (a search is typed, a selection or an
 * error is shown) or while the search field has the focus (the phone keyboard
 * is open).
 *
 * Used by: RoomList.
 */
export function useCollapsingHeader(locked: boolean): {
  /** Below 769 px: the header lives in the scroller and folds. */
  isPhone: boolean
  collapsed: boolean
  headerRef: RefObject<HTMLDivElement | null>
  onScroll: (scrollTop: number) => void
  focusProps: {
    onFocus: (event: FocusEvent<HTMLElement>) => void
    onBlur: (event: FocusEvent<HTMLElement>) => void
  }
} {
  // noSsr: read the screen at the first render, so a phone never starts as
  // a desktop and then moves the header (which would unmount the search field)
  const isPhone = useMediaQuery(useTheme().breakpoints.down('md'), {
    noSsr: true
  })
  const [isHidden, setIsHidden] = useState(false)
  const [hasFocus, setHasFocus] = useState(false)
  const last = useRef(0)
  const headerRef = useRef<HTMLDivElement>(null)

  const onScroll = (top: number): void => {
    // The header sits first in the scroller (Stack, which reports only
    // `scrollTop`), so its parent tells where the end is.
    const scroller = headerRef.current?.parentElement
    if (isRebound(top, last.current, scroller)) {
      last.current = top
      return
    }
    const next = nextHidden(top, last.current, headerRef.current?.offsetHeight)
    if (next === null) return
    setIsHidden(next)
    last.current = top
  }

  return {
    isPhone,
    collapsed: isPhone && isHidden && !locked && !hasFocus,
    headerRef,
    onScroll,
    focusProps: {
      // Every focus received decides again: only the search field opens the
      // phone keyboard, so a chip or the bell (even right after the field)
      // leaves the header free to fold
      onFocus: event => {
        setHasFocus(isTextField(event.target))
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
