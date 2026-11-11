import type { KeyboardEvent } from 'react'

/**
 * True when a keydown is the Enter that confirms an IME candidate (Japanese,
 * Chinese, Korean, accents): it belongs to the composition and must act
 * nowhere. Chrome and Firefox set `isComposing`. Safari reports it false on
 * the confirming keydown but sets keyCode 229 (WebKit bug 165004). keyCode 229
 * is trusted only with key 'Enter': Android virtual keyboards report 229 for
 * other keys.
 *
 * Used by: Composer, useSuggestions, and isSubmitEnter below
 */
export function isImeEnter(event: KeyboardEvent): boolean {
  return (
    event.key === 'Enter' &&
    (event.nativeEvent.isComposing ||
      // oxlint-disable-next-line typescript/no-deprecated -- Safari reports isComposing false on the confirming keydown, keyCode 229 is the only signal (guide, Strategy 1)
      event.nativeEvent.keyCode === 229)
  )
}

/**
 * True when a keydown is an Enter meant to submit or pick, not one that
 * confirms an IME candidate.
 *
 * Used by: AddAccountDialog, StatusDialog, Composer, useSuggestions,
 * QuickSwitcher, PublicRoomsDialog
 */
export function isSubmitEnter(event: KeyboardEvent): boolean {
  return event.key === 'Enter' && !isImeEnter(event)
}
