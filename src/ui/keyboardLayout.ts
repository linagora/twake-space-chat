import { useSyncExternalStore } from 'react'

import type { KeyboardLayout } from '@/domain/shortcuts'

// The Keyboard Map API is in Chromium alone and not in every lib.dom: the
// one method used, declared here rather than an `any`.
interface KeyboardMap {
  getLayoutMap: () => Promise<KeyboardLayout>
}

const listeners = new Set<() => void>()
let layout: KeyboardLayout | undefined
let isRequested = false

// ponytail: read once per page; a layout switched meanwhile shows after a
// reload (the `layoutchange` event is skipped)
async function request(): Promise<void> {
  isRequested = true
  const { keyboard } = navigator as Navigator & { keyboard?: KeyboardMap }
  if (!keyboard) return
  try {
    layout = await keyboard.getLayoutMap()
  } catch {
    // Refused by the browser: the US print stays
    return
  }
  listeners.forEach(listener => {
    listener()
  })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!isRequested) void request()
  return () => {
    listeners.delete(listener)
  }
}

/**
 * What each physical key prints on the user's keyboard, so that a shortcut
 * shows « Z » where an AZERTY keyboard has it. Asks the browser once
 * (`navigator.keyboard.getLayoutMap()`), keeps the answer for the page and
 * hands it out with useSyncExternalStore, so that every reader renders again
 * when it arrives. Undefined until then, and where the browser has no such
 * API (Firefox, Safari).
 *
 * Used by: ShortcutsSettings, ShortcutsDialog.
 */
export function useKeyboardLayout(): KeyboardLayout | undefined {
  return useSyncExternalStore(
    subscribe,
    () => layout,
    () => undefined
  )
}
