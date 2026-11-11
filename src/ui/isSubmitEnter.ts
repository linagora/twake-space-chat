import type { KeyboardEvent } from 'react'

/**
 * True when a keydown is an Enter meant to submit, not one that confirms an
 * IME candidate (Japanese, Chinese, Korean). While composing, the browser
 * sets `isComposing`, as the Composer already checks. Safari reports it false
 * on the confirming keydown but sets keyCode 229 (WebKit bug 165004), so that
 * case is covered too.
 *
 * Used by: AddAccountDialog, StatusDialog
 */
export function isSubmitEnter(event: KeyboardEvent): boolean {
  return (
    event.key === 'Enter' &&
    !event.nativeEvent.isComposing &&
    // oxlint-disable-next-line typescript/no-deprecated -- Safari reports isComposing false on the confirming keydown, keyCode 229 is the only signal (guide, Strategy 1)
    event.nativeEvent.keyCode !== 229
  )
}
