// Local design system: the one message under the pointer and the one holding
// the focus, read from the native events of the page (2026-12-04). Each row
// used to keep its own flag from React's pointer and focus events, and rows
// stayed « hovered » when an event never came (Chromium sends no pointerout
// once the lazy toolbar replaces the node under the pointer; React builds
// onPointerLeave from pointerout alone): toolbars piled up. Here one pointer
// gives one message, one focus one message: the illegal state cannot be held.
import { flushSync } from 'react-dom'

/** The row of a message, as MessageBubble marks it. */
const ROW = '[data-message]'

let pointed: Element | null = null
let focused: Element | null = null
const listeners = new Set<() => void>()

/** The message an event target is in; null outside any (a backdrop, a menu in a portal, the page). */
const rowOf = (node: EventTarget | null): Element | null =>
  node instanceof Element ? node.closest(ROW) : null

/** Where the pointer or the focus goes, for an event that leaves. */
const relatedOf = (event: Event): EventTarget | null =>
  event instanceof MouseEvent || event instanceof FocusEvent
    ? event.relatedTarget
    : null

function set(nextPointed: Element | null, nextFocused: Element | null): void {
  // Moving inside one message changes nothing: no row renders
  if (nextPointed === pointed && nextFocused === focused) return
  pointed = nextPointed
  focused = nextFocused
  for (const listener of listeners) listener()
}

// The pointer is where `pointerover` lands, or where `pointerout` says it goes
// (null: it left the window). React renders the two rows that changed at its
// next microtask, not inside the event: nothing else is flushed
const onPointerOver = (event: Event): void => {
  set(rowOf(event.target), focused)
}
const onPointerOut = (event: Event): void => {
  set(rowOf(relatedOf(event)), focused)
}
// Flushed at once: a finger on a message (a touch has no hover before it)
// finds its toolbar in the same event (long press, D634)
const onPointerDown = (event: Event): void => {
  flushSync(() => {
    onPointerOver(event)
  })
}
// Not flushed: a focus moved by React itself (a menu closing) arrives during
// its commit, where flushSync may not run
const onFocusIn = (event: Event): void => {
  set(pointed, rowOf(event.target))
}
const onFocusOut = (event: Event): void => {
  set(pointed, rowOf(relatedOf(event)))
}

const HANDLERS: readonly [string, (event: Event) => void][] = [
  ['pointerover', onPointerOver],
  ['pointerdown', onPointerDown],
  ['pointerout', onPointerOut],
  ['focusin', onFocusIn],
  ['focusout', onFocusOut]
]

/**
 * Listens to the pointer and the focus for `listener`, which is called when
 * the pointed or the focused message changes.
 *
 * How it works: the listeners go on the document, in the capture phase (a
 * handler that stops the event cannot hide it), with the first subscriber,
 * and leave with the last, which also forgets both messages. Made for
 * `useSyncExternalStore`.
 *
 * Used by: useLazyToolbar.
 *
 * @returns the unsubscribe.
 */
export function subscribeEngaged(listener: () => void): () => void {
  if (listeners.size === 0)
    for (const [type, handler] of HANDLERS)
      document.addEventListener(type, handler, true)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    for (const [type, handler] of HANDLERS)
      document.removeEventListener(type, handler, true)
    pointed = null
    focused = null
  }
}

/**
 * Whether `row` is the message under the pointer or the one holding the focus.
 *
 * Used by: useLazyToolbar, as the snapshot of `useSyncExternalStore`.
 */
export const isEngagedRow = (row: Element | null): boolean =>
  row !== null && (row === pointed || row === focused)

/**
 * Makes `row` the pointed message before any pointer event says so: a right
 * click with no hover before looks for the « … » of the message at once.
 * Null when a menu opens: the pointer is on the menu and its backdrop, no
 * longer on a message, until a pointer event says where it went.
 *
 * Used by: useLazyToolbar (`ensure`, `useHoldEngaged`).
 */
export function point(row: Element | null): void {
  set(row, focused)
}
