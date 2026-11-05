// The window a call floats in (D571): where it stands, how large it is, and
// when the call shows in it rather than in its room.

export interface WindowRect {
  x: number
  y: number
  width: number
  height: number
}

export interface WindowViewport {
  width: number
  height: number
}

export type WindowCorner =
  'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

/** The side or corner of the window that a resize pulls. */
export type WindowEdge = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se'

export type WindowSize = 'small' | 'medium' | 'large'

export const CALL_WINDOW_SIZES: Record<
  WindowSize,
  { width: number; height: number }
> = {
  small: { width: 320, height: 260 },
  medium: { width: 420, height: 340 },
  large: { width: 640, height: 480 }
}

const LEAST = CALL_WINDOW_SIZES.small
/** At the start only: off the edge of the page, above the send button. */
const START_RIGHT = 16
const START_BOTTOM = 88

const within = (value: number, least: number, most: number): number =>
  Math.max(least, Math.min(value, most))

/** The window whole on the screen, whatever it was given. */
export function fitWindow(
  rect: WindowRect,
  screen: WindowViewport
): WindowRect {
  const width = Math.min(Math.max(rect.width, LEAST.width), screen.width)
  const height = Math.min(Math.max(rect.height, LEAST.height), screen.height)
  return {
    x: within(rect.x, 0, screen.width - width),
    y: within(rect.y, 0, screen.height - height),
    width,
    height
  }
}

export function defaultCallWindow(screen: WindowViewport): WindowRect {
  const { width, height } = CALL_WINDOW_SIZES.medium
  return fitWindow(
    {
      x: screen.width - width - START_RIGHT,
      y: screen.height - height - START_BOTTOM,
      width,
      height
    },
    screen
  )
}

export function moveWindow(
  rect: WindowRect,
  dx: number,
  dy: number,
  screen: WindowViewport
): WindowRect {
  return fitWindow({ ...rect, x: rect.x + dx, y: rect.y + dy }, screen)
}

export function placeInCorner(
  rect: WindowRect,
  corner: WindowCorner,
  screen: WindowViewport
): WindowRect {
  return fitWindow(
    {
      ...rect,
      x: corner.endsWith('left') ? 0 : screen.width,
      y: corner.startsWith('top') ? 0 : screen.height
    },
    screen
  )
}

export function setWindowSize(
  rect: WindowRect,
  size: WindowSize,
  screen: WindowViewport
): WindowRect {
  return fitWindow({ ...rect, ...CALL_WINDOW_SIZES[size] }, screen)
}

/** One axis of a resize: `isStart` pulls its left or top side. */
function resizeAxis(
  start: number,
  length: number,
  delta: number,
  isStart: boolean,
  isEnd: boolean,
  least: number,
  screen: number
): { start: number; length: number } {
  if (isStart) {
    const end = start + length
    const next = within(start + delta, 0, end - least)
    return { start: next, length: end - next }
  }
  if (isEnd) {
    return { start, length: within(length + delta, least, screen - start) }
  }
  return { start, length }
}

export function resizeWindow(
  rect: WindowRect,
  edge: WindowEdge,
  dx: number,
  dy: number,
  screen: WindowViewport
): WindowRect {
  const across = resizeAxis(
    rect.x,
    rect.width,
    dx,
    edge.includes('w'),
    edge.includes('e'),
    LEAST.width,
    screen.width
  )
  const down = resizeAxis(
    rect.y,
    rect.height,
    dy,
    edge.includes('n'),
    edge.includes('s'),
    LEAST.height,
    screen.height
  )
  return {
    x: across.start,
    y: down.start,
    width: across.length,
    height: down.length
  }
}

/** What the browser kept, once read: anything else is forgotten. */
export function parseCallWindow(stored: string | null): WindowRect | null {
  if (!stored) return null
  let value: unknown
  try {
    value = JSON.parse(stored)
  } catch {
    return null
  }
  if (typeof value !== 'object' || value === null) return null
  const { x, y, width, height } = value as Record<string, unknown>
  const numbers = [x, y, width, height]
  return numbers.every(Number.isFinite)
    ? ({ x, y, width, height } as WindowRect)
    : null
}

export interface CallPlacement {
  /** The room of the call that floats; the room shown stays free. */
  detachedRoomId: string | null
  /** The room on screen, as last seen. */
  shownRoomId: string | null
}

export const noCallPlacement: CallPlacement = {
  detachedRoomId: null,
  shownRoomId: null
}

/**
 * The placement once the screen shows `shownRoomId`. Leaving the room of the
 * call detaches it and coming back does not put it back; arriving in it, as
 * an answered call does, keeps it large.
 */
export function placeCall(
  state: CallPlacement,
  now: { shownRoomId: string | null; callRoomId: string | null }
): CallPlacement {
  const { shownRoomId, callRoomId } = now
  const hasLeftIt =
    callRoomId !== null &&
    state.shownRoomId === callRoomId &&
    shownRoomId !== callRoomId
  return {
    shownRoomId,
    detachedRoomId:
      hasLeftIt || (callRoomId !== null && state.detachedRoomId === callRoomId)
        ? callRoomId
        : null
  }
}

export function isCallFloating(
  state: CallPlacement,
  callRoomId: string | null
): boolean {
  return (
    callRoomId !== null &&
    (state.detachedRoomId === callRoomId || state.shownRoomId !== callRoomId)
  )
}
