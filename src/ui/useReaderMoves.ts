import { useEffect, useRef, type RefObject } from 'react'

import { type PlacedMessage } from './scrollMemory'

// Share of the history scrolled, up or down, past which the next page loads
const PAGE_AT_SCROLLED = 0.8
// A scroll this soon after the wheel, a touch, a key or the scroll bar is
// the reader's own
const READER_SCROLL_MS = 1000
/** Keys that scroll the timeline. */
export const SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' '
])
const READER_EVENTS = [
  'wheel',
  'touchmove',
  'keydown',
  'pointermove',
  'pointerdown'
]

/**
 * When the reader last moved the timeline themself: only their own scrolling
 * asks for older messages, never the reader put back where they were after
 * a page (which moved the timeline again, D19).
 *
 * How it works: an Effect listens, on the window and in the capture phase,
 * to the wheel, touches, scroll keys and the pointer on the scroll bar, and
 * notes the time of each one aimed at the timeline. A move also lets go of
 * the message kept in place (`placeRef`): the reader chose where to be.
 *
 * Used by: useTimelineHistory.
 *
 * @returns A ref holding the time (epoch ms) of the last move of the reader.
 */
export function useReaderMoves(
  scroller: RefObject<HTMLDivElement | null>,
  placeRef: RefObject<PlacedMessage | null>
): RefObject<number> {
  const movedByReaderAt = useRef(0)
  useEffect(() => {
    const mark = (event: Event): void => {
      if (!isReaderMove(event, scroller.current)) return
      movedByReaderAt.current = Date.now()
      placeRef.current = null
    }
    for (const type of READER_EVENTS) {
      window.addEventListener(type, mark, { capture: true, passive: true })
    }
    return () => {
      for (const type of READER_EVENTS) {
        window.removeEventListener(type, mark, { capture: true })
      }
    }
  }, [scroller, placeRef])
  return movedByReaderAt
}

/** A wheel, a touch, a scroll key or a drag of the scroll bar, aimed at the timeline. */
function isReaderMove(event: Event, timeline: HTMLElement | null): boolean {
  if (event instanceof KeyboardEvent && !SCROLL_KEYS.has(event.key)) {
    return false
  }
  // The scroll bar is the timeline itself; a button in it is not
  if (event instanceof PointerEvent) {
    return event.buttons !== 0 && event.target === timeline
  }
  return isAimedAt(event, timeline)
}

/**
 * A wheel, a touch or a key aimed at the timeline: not one on the room list
 * or in the composer beside it, which would ask for older messages as the
 * room opens (the reader put back near the top of its window).
 */
export function isAimedAt(event: Event, timeline: HTMLElement | null): boolean {
  const { target } = event
  if (!timeline || !(target instanceof Node)) return false
  // A key with nothing focused scrolls the timeline last pressed
  return timeline.contains(target) || target === document.body
}

/** The reader went most of the way to the top, or to the bottom. */
function isNearEnd(element: HTMLElement, end: 'top' | 'bottom'): boolean {
  const scrollable = element.scrollHeight - element.clientHeight
  return end === 'top'
    ? element.scrollTop < scrollable * (1 - PAGE_AT_SCROLLED)
    : element.scrollTop > scrollable * PAGE_AT_SCROLLED
}

/** A scroll now is the reader's own: they moved a moment ago. */
export const isReaderScroll = (movedByReaderAt: number): boolean =>
  Date.now() - movedByReaderAt < READER_SCROLL_MS

/**
 * Asks for the next page where the reader's own scroll goes: up past 80 %
 * of the history (`loadOlder`, null when there is none to ask), down past
 * 80 % below a message far back (`loadNewer`). A scroll that is not the
 * reader's (`movedByReaderAt` older than a second) asks nothing.
 *
 * Used by: useTimelineHistory (its `onScroll`).
 */
export function pageAtReaderScroll(
  element: HTMLElement | null,
  movedByReaderAt: number,
  loadOlder: (() => void) | null,
  loadNewer: () => void
): void {
  if (!element || !isReaderScroll(movedByReaderAt)) return
  // Read 80 % of the way up: the next page comes before the top
  if (loadOlder && isNearEnd(element, 'top')) loadOlder()
  // And down, below a message far back
  if (isNearEnd(element, 'bottom')) loadNewer()
}
