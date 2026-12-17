import { useRef, useSyncExternalStore, type PointerEvent } from 'react'

const MIN_DISTANCE = 50
const ZOOM_EPSILON = 0.01

const onZoomChange = (notify: () => void): (() => void) => {
  const viewport = window.visualViewport
  viewport?.addEventListener('resize', notify)
  return () => viewport?.removeEventListener('resize', notify)
}

export function usePageZoomed(): boolean {
  return useSyncExternalStore(
    onZoomChange,
    () => (window.visualViewport?.scale ?? 1) > 1 + ZOOM_EPSILON
  )
}

function swipeStep(dx: number, dy: number): 'onNext' | 'onPrevious' | null {
  if (Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < 2 * Math.abs(dy))
    return null
  return dx < 0 ? 'onNext' : 'onPrevious'
}

function startPoint(
  event: PointerEvent,
  fingerCount: number
): { x: number; y: number } | null {
  const own = (event.target as Element).closest('video,iframe')
  return fingerCount === 1 && !own
    ? { x: event.clientX, y: event.clientY }
    : null
}

export interface SwipeHandlers {
  onPointerDown: (event: PointerEvent) => void
  onPointerUp: (event: PointerEvent) => void
  onPointerCancel: (event: PointerEvent) => void
}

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
