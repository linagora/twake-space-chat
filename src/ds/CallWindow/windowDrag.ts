import {
  type PointerEvent,
  type RefObject,
  useLayoutEffect,
  useRef
} from 'react'

import { EASE_DRAWER, prefersReducedMotion } from '../motion'

export interface CallWindowRect {
  x: number
  y: number
  width: number
  height: number
}

export type CallWindowEdge = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se'

function edgePlaces({
  side,
  corner,
  outside
}: {
  side: number
  corner: number
  outside: number
}): Record<CallWindowEdge, object> {
  const at = -outside
  const thick = side + outside
  const square = corner + outside
  return {
    n: { top: at, left: corner, right: corner, height: thick },
    s: { bottom: at, left: corner, right: corner, height: thick },
    w: { left: at, top: corner, bottom: corner, width: thick },
    e: { right: at, top: corner, bottom: corner, width: thick },
    nw: { top: at, left: at, width: square, height: square },
    ne: { top: at, right: at, width: square, height: square },
    sw: { bottom: at, left: at, width: square, height: square },
    se: { bottom: at, right: at, width: square, height: square }
  }
}

export const FINE_EDGES = edgePlaces({ side: 6, corner: 14, outside: 0 })
export const COARSE_EDGES = edgePlaces({ side: 12, corner: 12, outside: 16 })
export const EDGES = Object.keys(FINE_EDGES) as CallWindowEdge[]

const px = (value: number): string => `${String(value)}px`

function showAt(
  box: HTMLElement,
  from: CallWindowRect,
  next: CallWindowRect,
  edge: CallWindowEdge | null
): void {
  if (edge === null) {
    box.style.transform = `translate(${px(next.x - from.x)}, ${px(next.y - from.y)})`
    return
  }
  Object.assign(box.style, {
    left: px(next.x),
    top: px(next.y),
    width: px(next.width),
    height: px(next.height)
  })
}

export interface WindowDragCallbacks {
  onDrag: (drag: {
    from: CallWindowRect
    edge: CallWindowEdge | null
    dx: number
    dy: number
  }) => CallWindowRect
  onDone: (kind: 'moved' | 'resized', rect: CallWindowRect) => void
}

interface DragHandlers {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void
  onPointerMove: (event: PointerEvent<HTMLElement>) => void
  onPointerUp: () => void
  onPointerCancel: () => void
  onLostPointerCapture: () => void
}

export function useWindowDrag({
  rect,
  onDrag,
  onDone
}: {
  rect: CallWindowRect
} & WindowDragCallbacks): {
  box: RefObject<HTMLDivElement | null>
  dragging: (edge: CallWindowEdge | null) => DragHandlers
} {
  const box = useRef<HTMLDivElement>(null)
  const press = useRef<{
    x: number
    y: number
    rect: CallWindowRect
    shown: CallWindowRect | null
  } | null>(null)

  const dragging = (edge: CallWindowEdge | null): DragHandlers => {
    const release = (): void => {
      const done = press.current
      press.current = null
      if (!done?.shown) return
      if (box.current) box.current.style.transform = ''
      onDone(edge ? 'resized' : 'moved', done.shown)
    }
    return {
      onPointerDown: event => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        if (box.current) box.current.style.transition = ''
        press.current = {
          x: event.clientX,
          y: event.clientY,
          rect,
          shown: null
        }
      },
      onPointerMove: event => {
        const from = press.current
        if (!from) return
        from.shown = onDrag({
          from: from.rect,
          edge,
          dx: event.clientX - from.x,
          dy: event.clientY - from.y
        })
        if (box.current) showAt(box.current, from.rect, from.shown, edge)
      },
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release
    }
  }
  return { box, dragging }
}

const GLIDE_MS = 250

export function useGlide(
  box: RefObject<HTMLElement | null>,
  rect: CallWindowRect,
  from: RefObject<CallWindowRect | null>
): void {
  useLayoutEffect(() => {
    const start = from.current
    from.current = null
    const element = box.current
    if (!start || !element || prefersReducedMotion()) return
    element.style.transition = 'none'
    element.style.transform = `translate(${String(start.x - rect.x)}px, ${String(start.y - rect.y)}px)`
    element.getBoundingClientRect()
    element.style.transition = `transform ${String(GLIDE_MS)}ms ${EASE_DRAWER}`
    element.style.transform = ''
  }, [rect, box, from])
}
