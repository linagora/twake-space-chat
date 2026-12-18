import { useEffect, useRef, type RefObject } from 'react'

import { type PlacedMessage } from './scrollMemory'

const PAGE_AT_SCROLLED = 0.8
const READER_SCROLL_MS = 1000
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

function isReaderMove(event: Event, timeline: HTMLElement | null): boolean {
  if (event instanceof KeyboardEvent && !SCROLL_KEYS.has(event.key)) {
    return false
  }
  if (typeof PointerEvent !== 'undefined' && event instanceof PointerEvent) {
    return event.buttons !== 0 && event.target === timeline
  }
  return isAimedAt(event, timeline)
}

export function isAimedAt(event: Event, timeline: HTMLElement | null): boolean {
  const { target } = event
  if (!timeline || !(target instanceof Node)) return false
  return timeline.contains(target) || target === document.body
}

function isNearEnd(element: HTMLElement, end: 'top' | 'bottom'): boolean {
  const scrollable = element.scrollHeight - element.clientHeight
  return end === 'top'
    ? element.scrollTop < scrollable * (1 - PAGE_AT_SCROLLED)
    : element.scrollTop > scrollable * PAGE_AT_SCROLLED
}

export function pageAtReaderScroll(
  element: HTMLElement | null,
  movedByReaderAt: number,
  loadOlder: (() => void) | null,
  loadNewer: () => void
): void {
  if (!element || Date.now() - movedByReaderAt >= READER_SCROLL_MS) return
  if (loadOlder && isNearEnd(element, 'top')) loadOlder()
  if (isNearEnd(element, 'bottom')) loadNewer()
}
