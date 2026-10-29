import { useSyncExternalStore } from 'react'

// A message for work that ends after its screen closed (the people of a new
// group): shown by the App, whichever screen is open
let notice: string | null = null
const listeners = new Set<() => void>()

export function showBackgroundNotice(message: string | null): void {
  notice = message
  listeners.forEach(listener => {
    listener()
  })
}

export function useBackgroundNotice(): string | null {
  return useSyncExternalStore(
    listener => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => notice
  )
}
