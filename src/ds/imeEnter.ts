import type { KeyboardEvent } from 'react'

export function isImeKey(event: globalThis.KeyboardEvent): boolean {
  // oxlint-disable-next-line typescript/no-deprecated -- Safari reports isComposing false on the confirming keydown, keyCode 229 is the only signal (guide, Strategy 1)
  return event.isComposing || event.keyCode === 229
}

export function isImeEnter(event: KeyboardEvent): boolean {
  return event.key === 'Enter' && isImeKey(event.nativeEvent)
}

export function isSubmitEnter(event: KeyboardEvent): boolean {
  return event.key === 'Enter' && !isImeEnter(event)
}
