// Local design system: the room at the end of what scrolls under the thread
// windows. Their tabs sit over the bottom of every screen and hid the
// reactions and the « seen by » of the last message: while a window is there,
// what scrolls under them ends with the room up to the top of the tabs;
// without a window, nothing (Clément, 2026-11-23). Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { scrollerOf } from '../scrollerOf'

const GAP = '[data-testid="floating-windows-gap"]'
/** Set on the parent of a scroller with room: what floats over it rises too. */
export const FLOATING_WINDOWS_GAP = '--floating-windows-gap'
/** Set there while an open window covers the right end: how far from the right
 *  edge what floats over the scroller stands, to clear the window. */
export const FLOATING_WINDOWS_ASIDE = '--floating-windows-aside'
/** Set to `row` where nothing is left beside the windows: it goes above them. */
export const FLOATING_WINDOWS_FLOW = '--floating-windows-flow'
// A round button of the Timeline, its margin from the edges, and from a window
// below it
const BUTTON = 48
const MARGIN = 16
const ABOVE = 8
// Menus, popovers, dialogs and the side pane of a phone: over the windows
const OVERLAY = '.MuiModal-root, [aria-modal="true"]'

interface Edges {
  top: number
  bottom: number
  left: number
  right: number
}

/**
 * The room a scroller needs at its end so that its last row clears the tabs
 * of the windows: none beside them, nor above their top. The bottom counts
 * no lower than the screen: a box that grows with its content would
 * otherwise take its own room again at each update.
 */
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

/** The top of the highest tab: an open window counts as a tab at its foot. */
function tabsTopOf(windows: readonly Element[]): number {
  return Math.min(
    ...windows.map(
      frame =>
        frame.getBoundingClientRect().bottom -
        (frame.firstElementChild?.getBoundingClientRect().height ?? 0)
    )
  )
}

/** Where what floats over the bottom right of a scroller goes. */
interface Place {
  /** How far it rises from its place. */
  lift: number
  /** Its distance from the right edge; null: its place. */
  aside: number | null
  isRow: boolean
}

/** The open windows that float over the page: full screen on a phone, no. */
function openBoxesOf(windows: readonly Element[]): DOMRect[] {
  return windows
    .filter(
      frame =>
        frame.getAttribute('data-minimized') === 'false' &&
        getComputedStyle(frame).position !== 'fixed'
    )
    .map(frame => frame.getBoundingClientRect())
}

/**
 * Where the round buttons of a scroller clear the open windows (WCAG 2.4.11):
 * above the tabs (`room`) and, where a window covers them, left of every
 * window in their way; with nothing left there, in a row above the windows
 * (their top stays 180 px down, under the header of the room).
 * `open` goes from right to left, as the stack lays the windows out.
 */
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
  // From the foot of the stack: a window still arriving is drawn lower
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
  tabsTop: number
): { room: number; place: Place } {
  // Not in a window itself, nor in what opens over them
  if (stack.contains(gap) || gap.closest(OVERLAY)) {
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

// Written only when it changes: a style write between two rect reads makes
// the next read lay the page out again, at every mutation while scrolling.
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
  // Hidden, not 0 px high: a `gap` of the flex box around adds nothing
  setStyle(gap.style, 'display', room > 0 ? 'block' : '')
  setStyle(gap.style, 'height', pxOrNone(room))
}

function setPlace(holder: HTMLElement, place: Place): void {
  setStyle(holder.style, FLOATING_WINDOWS_GAP, pxOrNone(place.lift))
  setStyle(holder.style, FLOATING_WINDOWS_ASIDE, pxOrNone(place.aside))
  setStyle(holder.style, FLOATING_WINDOWS_FLOW, place.isRow ? 'row' : '')
}

/**
 * Gives each `FloatingWindowsGap` of the page the room under the windows of
 * `stack` (none with no stack, or no window in it), and tells what floats over
 * its scroller where to stand, clear of the open windows. Called by the stack on
 * every change of the page: `wereShown` says whether a gap has room, so that
 * the page without windows costs one query. Returns it for the next call.
 * ponytail: two scrollers with one parent share the variable; only the
 * Timeline reads it.
 */
export function updateFloatingWindowsGaps(
  stack: HTMLElement | null,
  wereShown: boolean
): boolean {
  const windows = stack ? [...stack.querySelectorAll('[data-thread-id]')] : []
  if (windows.length === 0 && !wereShown) return false
  const tabsTop = tabsTopOf(windows)
  // Every read (styles, rects) before any write: one layout per call
  const places = [...document.querySelectorAll<HTMLElement>(GAP)].map(gap => {
    const scroller = scrollerOf(gap)
    const found =
      stack && scroller
        ? placeOf(gap, scroller, stack, windows, tabsTop)
        : { room: 0, place: NOWHERE }
    return { gap, holder: scroller?.parentElement, ...found }
  })
  for (const { gap, holder, room, place } of places) {
    setRoom(gap, room)
    if (holder) setPlace(holder, place)
  }
  return places.some(({ room }) => room > 0)
}

/**
 * Put last in what scrolls (Timeline, Stack `scroll`, the side pane of
 * ChatShell, DetailPage): hidden until a thread window floats over its end,
 * then as high as what the tabs cover. Its height is set by the
 * `FloatingWindowStack`, out of React: no render at each change of the page.
 */
export function FloatingWindowsGap(): ReactElement {
  return (
    <Box
      data-testid="floating-windows-gap"
      aria-hidden
      sx={{ display: 'none', flexShrink: 0 }}
    />
  )
}
