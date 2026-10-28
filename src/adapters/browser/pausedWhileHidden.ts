import { type Presence } from '@/application/ports/Presence'

/** What the decorator reads of the page. */
export interface VisiblePage {
  readonly hidden: boolean
  addEventListener(type: 'visibilitychange', listener: () => void): void
  removeEventListener(type: 'visibilitychange', listener: () => void): void
}

/**
 * The presence of D54, listened to only while the page is visible: a hidden
 * tab sends no request, and the user stops being kept online by it.
 */
export function pausedWhileHidden(
  presence: Presence,
  page: VisiblePage = document
): Presence {
  return {
    fetchStatus: userId => presence.fetchStatus(userId),
    fetchPresence: userId => presence.fetchPresence(userId),
    saveStatus: (text, preset) => presence.saveStatus(text, preset),
    savePreset: preset => presence.savePreset(preset),
    subscribe: listener => {
      let unsubscribe: (() => void) | null = null
      const onVisibility = (): void => {
        if (page.hidden) {
          unsubscribe?.()
          unsubscribe = null
        } else {
          unsubscribe ??= presence.subscribe(listener)
        }
      }
      page.addEventListener('visibilitychange', onVisibility)
      onVisibility()
      return () => {
        page.removeEventListener('visibilitychange', onVisibility)
        unsubscribe?.()
      }
    }
  }
}
