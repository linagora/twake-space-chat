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

function roomOf(
  gap: HTMLElement,
  scroller: HTMLElement,
  stack: HTMLElement,
  tabsTop: number
): number {
  // Not in a window itself, nor in what opens over them
  if (stack.contains(gap) || gap.closest(OVERLAY)) return 0
  return roomUnderWindows(
    scroller.getBoundingClientRect(),
    stack.getBoundingClientRect(),
    tabsTop,
    window.innerHeight
  )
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

function setRoom(
  gap: HTMLElement,
  holder: HTMLElement | null | undefined,
  room: number
): void {
  const height = room > 0 ? `${String(room)}px` : ''
  // Hidden, not 0 px high: a `gap` of the flex box around adds nothing
  setStyle(gap.style, 'display', room > 0 ? 'block' : '')
  setStyle(gap.style, 'height', height)
  if (holder) setStyle(holder.style, FLOATING_WINDOWS_GAP, height)
}

/**
 * Gives each `FloatingWindowsGap` of the page the room under the windows of
 * `stack` (none with no stack, or no window in it). Called by the stack on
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
  const rooms = [...document.querySelectorAll<HTMLElement>(GAP)].map(gap => {
    const scroller = scrollerOf(gap)
    const room = stack && scroller ? roomOf(gap, scroller, stack, tabsTop) : 0
    return { gap, holder: scroller?.parentElement, room }
  })
  for (const { gap, holder, room } of rooms) setRoom(gap, holder, room)
  return rooms.some(({ room }) => room > 0)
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
