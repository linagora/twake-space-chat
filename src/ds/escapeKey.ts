// Local design system: who an Escape belongs to. One key closes many things
// (a menu, a dialog, a list of suggestions, a pane, a thread): each press
// closes one of them, the innermost first.
import { isImeKey } from './imeEnter'

const CLAIMED = 'data-claims-escape'

/**
 * Props of an element that closes on Escape through a listener on the page
 * (not a React handler), spread on it while that listener is on. A listener
 * on the page runs after every React handler, so a React handler that also
 * closes on Escape could not know it: it asks `isEscapeClaimed` and waits for
 * the next press.
 *
 * Used by: ChatShell (the side pane over the conversation),
 * MessageSelectionBar
 */
export const claimsEscape = { [CLAIMED]: '' }

/**
 * True while an element on the page closes on the next Escape by itself
 * (`claimsEscape`): reads the page, since those elements live anywhere in it.
 *
 * Used by: useThreadEscape
 */
export const isEscapeClaimed = (): boolean =>
  document.querySelector(`[${CLAIMED}]`) !== null

/**
 * True when a keydown is an Escape nothing used yet, which `own` may take:
 * not the key of an IME composition, not one a field already handled
 * (`defaultPrevented`: suggestions, a correction), and not pressed inside a
 * menu, a modal dialog or a list other than `own` itself. Takes the event of the
 * browser: a React handler passes `event.nativeEvent`.
 *
 * Used by: ChatShell, useThreadEscape
 *
 * @param own - The element that would close; it may be a dialog itself.
 */
export function isFreeEscape(
  event: globalThis.KeyboardEvent,
  own: Element | null
): boolean {
  if (event.key !== 'Escape' || event.defaultPrevented || isImeKey(event))
    return false
  // Not `instanceof Element`: the overlay page of Twake Space is another
  // window, with its own Element class
  const target =
    event.target !== null && 'closest' in event.target
      ? (event.target as Element)
      : null
  // A dialog that is not modal (a thread window) is part of the page, not a
  // layer over it: the side pane floating beside it still closes from there
  const layer = target?.closest(
    '[role="menu"],[role="dialog"]:not([aria-modal="false"]),[role="listbox"]'
  )
  return !layer || layer === own
}
