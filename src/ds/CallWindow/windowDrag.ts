// The edges of the call window and its drag (D571): the DOM follows the
// pointer, React draws only when it lets go (D629).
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

/** The side or corner that a resize pulls. */
export type CallWindowEdge = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se'

/**
 * Where each edge lies: `side` (`corner` for a corner) pixels over the window
 * and `outside` past it. Same keys in both sets, so the coarse one replaces
 * the fine one whole.
 */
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

/** The edges of a mouse (D571). */
export const FINE_EDGES = edgePlaces({ side: 6, corner: 14, outside: 0 })
// A finger (D629): 28 px targets (WCAG 2.5.8 asks 24), mostly past the
// window, so the bar keeps most of its height and the button all of its own
export const COARSE_EDGES = edgePlaces({ side: 12, corner: 12, outside: 16 })
/** Every edge, in the order they are drawn. */
export const EDGES = Object.keys(FINE_EDGES) as CallWindowEdge[]

const px = (value: number): string => `${String(value)}px`

/**
 * Shows the window at `next` without React (D629): a move is a `transform`
 * (no layout), a resize writes the box. Nothing renders at each move of the
 * pointer; the parent commits the rect when the pointer lets go. The
 * transform lasts only the drag: kept, it would hold every `position: fixed`
 * inside the window (see `motion.ts`).
 */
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

/** What the parent of a dragged window answers. */
export interface WindowDragCallbacks {
  /**
   * While the pointer drags: how far from where the press took the window,
   * by its bar (no edge) or an edge. Answers where the window shows now,
   * drawn without a render of React (D629).
   */
  onDrag: (drag: {
    from: CallWindowRect
    edge: CallWindowEdge | null
    dx: number
    dy: number
  }) => CallWindowRect
  /**
   * The pointer let go, or the system took it, after a move or a resize: the
   * rect last shown, for the parent to commit as `rect`.
   */
  onDone: (kind: 'moved' | 'resized', rect: CallWindowRect) => void
}

/** What a press of the bar or of an edge hands to its element. */
interface DragHandlers {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void
  onPointerMove: (event: PointerEvent<HTMLElement>) => void
  onPointerUp: () => void
  onPointerCancel: () => void
  onLostPointerCapture: () => void
}

/**
 * The drag of the call window, by its bar (no edge) or an edge.
 *
 * How it works: the press captures the pointer and notes where it started;
 * each move asks `onDrag` where the window goes and writes it to the root
 * through `box` (`showAt`), with no state, so React draws nothing (D629).
 * The release (pointerup, cancel or lostpointercapture, whichever comes
 * first; the others find nothing open) clears the transform and hands the
 * last rect to `onDone`.
 *
 * Used by: CallWindow.
 */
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
    /** Where the drag shows the window; null until the pointer moves. */
    shown: CallWindowRect | null
  } | null>(null)

  /** Dragging the bar (no edge) or an edge, whichever element it is pressed on. */
  const dragging = (edge: CallWindowEdge | null): DragHandlers => {
    const release = (): void => {
      const done = press.current
      press.current = null
      if (!done?.shown) return
      // Before the commit, in the same task: no frame shows both shifts
      if (box.current) box.current.style.transform = ''
      onDone(edge ? 'resized' : 'moved', done.shown)
    }
    return {
      onPointerDown: event => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        // The hand takes over a glide: nothing eases a drag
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
      // Always follows the release, and is all that comes when the browser
      // never says the button went up (Chromium, an alert() open)
      onLostPointerCapture: release
    }
  }
  return { box, dragging }
}

/** A window that changes corner from its menu glides there in 250 ms (D34). */
const GLIDE_MS = 250

/**
 * Makes the window glide to its new `rect` when a menu action chose it
 * (`from` is where it stood): the box already sits at the new place, a
 * `transform` puts it back where it was, then runs to nothing in 250 ms on
 * the curve of a drawer. A `transform` alone, so no layout and no render of
 * React; the loop of CallFrameHost reads the box each frame and follows.
 * Never for a drag (the press clears it) nor with « reduce motion ».
 */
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
    // Read, to commit that start before the transition is set
    element.getBoundingClientRect()
    element.style.transition = `transform ${String(GLIDE_MS)}ms ${EASE_DRAWER}`
    element.style.transform = ''
  }, [rect, box, from])
}
