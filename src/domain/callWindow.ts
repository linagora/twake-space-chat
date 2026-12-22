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

export type WindowEdge = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se'

const LEAST = { width: 320, height: 260 }
const START = { width: 420, height: 340 }
const START_RIGHT = 16
const START_BOTTOM = 88

const within = (value: number, least: number, most: number): number =>
  Math.max(least, Math.min(value, most))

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
  const { width, height } = START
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
  detachedRoomId: string | null
  shownRoomId: string | null
}

export const noCallPlacement: CallPlacement = {
  detachedRoomId: null,
  shownRoomId: null
}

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
