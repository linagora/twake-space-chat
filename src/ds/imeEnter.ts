import type { KeyboardEvent } from 'react'

/**
 * True when a keydown belongs to an IME composition, whatever the key. Chrome
 * and Firefox set `isComposing`; Safari reports it false on the key that ends
 * the composition but sets keyCode 229 (WebKit bug 165004). Takes the event of
 * the browser, not the one of React, so that a listener on the page can ask.
 *
 * Used by: isImeEnter below, isFreeEscape (ds/escapeKey.ts)
 */
export function isImeKey(event: globalThis.KeyboardEvent): boolean {
  // oxlint-disable-next-line typescript/no-deprecated -- Safari reports isComposing false on the confirming keydown, keyCode 229 is the only signal (guide, Strategy 1)
  return event.isComposing || event.keyCode === 229
}

/**
 * True when a keydown is the Enter that confirms an IME candidate (Japanese,
 * Chinese, Korean, accents): it belongs to the composition and must act
 * nowhere. Chrome and Firefox set `isComposing`. Safari reports it false on
 * the confirming keydown but sets keyCode 229 (WebKit bug 165004). keyCode 229
 * is trusted only with key 'Enter': Android virtual keyboards report 229 for
 * other keys.
 *
 * Used by: Composer, and isSubmitEnter below
 */
export function isImeEnter(event: KeyboardEvent): boolean {
  return event.key === 'Enter' && isImeKey(event.nativeEvent)
}

/**
 * True when a keydown is an Enter meant to submit or pick, not one that
 * confirms an IME candidate.
 *
 * Used by: AddAccountDialog, StatusDialog, Composer (code card),
 * QuickSwitcher, PublicRoomsDialog
 */
export function isSubmitEnter(event: KeyboardEvent): boolean {
  return event.key === 'Enter' && !isImeEnter(event)
}
