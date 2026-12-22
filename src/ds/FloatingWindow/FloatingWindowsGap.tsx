import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { scrollerOf } from '../scrollerOf'

const GAP = '[data-testid="floating-windows-gap"]'
export const FLOATING_WINDOWS_GAP = '--floating-windows-gap'
export const FLOATING_WINDOWS_ASIDE = '--floating-windows-aside'
export const FLOATING_WINDOWS_FLOW = '--floating-windows-flow'
const BUTTON = 48
const MARGIN = 16
const ABOVE = 8
const OVERLAY = '.MuiModal-root, [aria-modal="true"]'

interface Edges {
  top: number
  bottom: number
  left: number
  right: number
}

function roomUnderWindows(
  scroller: Edges,
  windows: Edges,
  tabsTop: number,
  screenBottom: number
): number {
  if (scroller.right <= windows.left || scroller.left >= windows.right) return 0
  return Math.max(
    0,
    Math.round(Math.min(scroller.bottom, screenBottom) - tabsTop)
  )
}

function tabsTopOf(windows: readonly Element[]): number {
  return Math.min(
    ...windows.map(
      frame =>
        frame.getBoundingClientRect().bottom -
        (frame.firstElementChild?.getBoundingClientRect().height ?? 0)
    )
  )
}

interface Place {
  lift: number
  aside: number | null
  isRow: boolean
}

function openBoxesOf(windows: readonly Element[]): DOMRect[] {
  return windows
    .filter(
      frame =>
        frame.getAttribute('data-minimized') === 'false' &&
        getComputedStyle(frame).position !== 'fixed'
    )
    .map(frame => frame.getBoundingClientRect())
}

function placeBesideWindows(
  scroller: Edges,
  foot: number,
  open: readonly DOMRect[],
  room: number
): Place {
  const start = scroller.right - MARGIN
  let edge = start
  for (const box of open) {
    if (box.left < edge && box.right > edge - BUTTON) edge = box.left - MARGIN
  }
  if (edge === start) return { lift: room, aside: null, isRow: false }
  if (edge - BUTTON >= scroller.left) {
    return {
      lift: room,
      aside: Math.round(scroller.right - edge),
      isRow: false
    }
  }
  const top = foot - Math.max(...open.map(box => box.height))
  const bottom = Math.min(scroller.bottom, window.innerHeight)
  return {
    lift: Math.round(bottom - top) + ABOVE - MARGIN,
    aside: null,
    isRow: true
  }
}

const NOWHERE: Place = { lift: 0, aside: null, isRow: false }

function placeOf(
  gap: HTMLElement,
  scroller: HTMLElement,
  stack: HTMLElement,
  windows: readonly Element[],
  tabsTop: number,
  composer: Element | null
): { room: number; place: Place } {
  // A room in the scroller of the composer lifts the windows, which grows the room again.
  if (
    stack.contains(gap) ||
    gap.closest(OVERLAY) ||
    scroller.contains(composer)
  ) {
    return { room: 0, place: NOWHERE }
  }
  const edges = scroller.getBoundingClientRect()
  const stackEdges = stack.getBoundingClientRect()
  const room = roomUnderWindows(edges, stackEdges, tabsTop, window.innerHeight)
  if (room === 0) return { room, place: NOWHERE }
  const open = openBoxesOf(windows)
  return {
    room,
    place: placeBesideWindows(edges, stackEdges.bottom, open, room)
  }
}

function setStyle(
  style: CSSStyleDeclaration,
  name: string,
  value: string
): void {
  if (style.getPropertyValue(name) === value) return
  if (value) style.setProperty(name, value)
  else style.removeProperty(name)
}

const pxOrNone = (value: number | null): string =>
  value ? `${String(value)}px` : ''

function setRoom(gap: HTMLElement, room: number): void {
  setStyle(gap.style, 'display', room > 0 ? 'block' : '')
  setStyle(gap.style, 'height', pxOrNone(room))
}

function setPlace(holder: HTMLElement, place: Place): void {
  setStyle(holder.style, FLOATING_WINDOWS_GAP, pxOrNone(place.lift))
  setStyle(holder.style, FLOATING_WINDOWS_ASIDE, pxOrNone(place.aside))
  setStyle(holder.style, FLOATING_WINDOWS_FLOW, place.isRow ? 'row' : '')
}

export function updateFloatingWindowsGaps(
  stack: HTMLElement | null,
  wereShown: boolean,
  composer: Element | null = null
): boolean {
  const windows = stack ? [...stack.querySelectorAll('[data-thread-id]')] : []
  if (windows.length === 0 && !wereShown) return false
  const tabsTop = tabsTopOf(windows)
  const places = [...document.querySelectorAll<HTMLElement>(GAP)].map(gap => {
    const scroller = scrollerOf(gap)
    const found =
      stack && scroller
        ? placeOf(gap, scroller, stack, windows, tabsTop, composer)
        : { room: 0, place: NOWHERE }
    return { gap, holder: scroller?.parentElement, ...found }
  })
  for (const { gap, holder, room, place } of places) {
    setRoom(gap, room)
    if (holder) setPlace(holder, place)
  }
  return places.some(({ room }) => room > 0)
}

export function FloatingWindowsGap(): ReactElement {
  return (
    <Box
      data-testid="floating-windows-gap"
      aria-hidden
      sx={{ display: 'none', flexShrink: 0 }}
    />
  )
}
