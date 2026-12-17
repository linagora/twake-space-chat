import { useSyncExternalStore } from 'react'

import type { KeyboardLayout } from '@/domain/shortcuts'

interface KeyboardMap {
  getLayoutMap: () => Promise<KeyboardLayout>
}

const listeners = new Set<() => void>()
let layout: KeyboardLayout | undefined
let isRequested = false

async function request(): Promise<void> {
  isRequested = true
  const { keyboard } = navigator as Navigator & { keyboard?: KeyboardMap }
  if (!keyboard) return
  try {
    layout = await keyboard.getLayoutMap()
  } catch {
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

export function useKeyboardLayout(): KeyboardLayout | undefined {
  return useSyncExternalStore(
    subscribe,
    () => layout,
    () => undefined
  )
}
