// Local design system: a horizontal swipe of one finger, for the viewer.
import { useRef, useSyncExternalStore, type PointerEvent } from 'react'

const MIN_DISTANCE = 50
// A scale this close to 1 is rounding, not a pinch
const ZOOM_EPSILON = 0.01

const onZoomChange = (notify: () => void): (() => void) => {
  const viewport = window.visualViewport
  viewport?.addEventListener('resize', notify)
  return () => viewport?.removeEventListener('resize', notify)
}

/**
 * True while the page is zoomed by a pinch: one finger then pans the page.
 * Subscribes with useSyncExternalStore to the `resize` of `visualViewport`
 * (absent in some browsers: scale 1). State, not a ref: the CSS `touch-action`
 * is read at the start of a touch, so it must be right before the next one.
 *
 * Used by: ImageViewer, useSwipe.
 */
export function usePageZoomed(): boolean {
  return useSyncExternalStore(
    onZoomChange,
    () => (window.visualViewport?.scale ?? 1) > 1 + ZOOM_EPSILON
  )
}

/** What a finger move means: a step, or nothing (too short, too oblique). */
function swipeStep(dx: number, dy: number): 'onNext' | 'onPrevious' | null {
  if (Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < 2 * Math.abs(dy))
    return null
  return dx < 0 ? 'onNext' : 'onPrevious'
}

/** Where a swipe starts: the first finger, unless on a video or a frame. */
function startPoint(
  event: PointerEvent,
  fingerCount: number
): { x: number; y: number } | null {
  const own = (event.target as Element).closest('video,iframe')
  return fingerCount === 1 && !own
    ? { x: event.clientX, y: event.clientY }
    : null
}

/** The pointer handlers of a box that steps on a horizontal swipe. */
export interface SwipeHandlers {
  onPointerDown: (event: PointerEvent) => void
  onPointerUp: (event: PointerEvent) => void
  onPointerCancel: (event: PointerEvent) => void
}

/**
 * Calls `onPrevious` on a swipe to the right and `onNext` on a swipe to the
 * left (one finger, `pointerType` touch, 50 px at least, twice as far
 * sideways as up or down).
 *
 * How it works: the start of a touch is kept in a ref (no render for a
 * gesture); a second finger (a pinch), a `pointercancel` (the system took the
 * touch over) or a touch that starts on a video or a frame (its own seek bar,
 * a PDF) forgets it, so nothing steps. A mouse is ignored: the arrows serve it.
 *
 * Used by: ImageViewer.
 */
export function useSwipe(
  steps:
    | {
        onPrevious: ((input: 'pointer') => void) | null
        onNext: ((input: 'pointer') => void) | null
      }
    | undefined,
  zoomed: boolean
): SwipeHandlers {
  const fingers = useRef(new Set<number>())
  const start = useRef<{ x: number; y: number } | null>(null)
  const forget = (event: PointerEvent): void => {
    fingers.current.delete(event.pointerId)
    start.current = null
  }
  return {
    onPointerDown: event => {
      // Zoomed: the finger pans the picture, it is no swipe
      if (event.pointerType !== 'touch' || zoomed) return
      fingers.current.add(event.pointerId)
      start.current = startPoint(event, fingers.current.size)
    },
    onPointerUp: event => {
      const from = start.current
      forget(event)
      if (!from) return
      const step = swipeStep(event.clientX - from.x, event.clientY - from.y)
      if (step) steps?.[step]?.('pointer')
    },
    onPointerCancel: forget
  }
}
