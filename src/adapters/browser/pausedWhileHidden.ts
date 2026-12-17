import { type Presence } from '@/application/ports/Presence'

export interface VisiblePage {
  readonly hidden: boolean
  hasFocus(): boolean
  addEventListener(type: 'visibilitychange', listener: () => void): void
  removeEventListener(type: 'visibilitychange', listener: () => void): void
}

export interface FocusWindow {
  addEventListener(type: 'focus' | 'blur', listener: () => void): void
  removeEventListener(type: 'focus' | 'blur', listener: () => void): void
}

export function pausedWhileHidden(
  presence: Presence,
  page: VisiblePage = document,
  win: FocusWindow = window
): Presence {
  const whileVisible = (start: () => () => void): (() => void) => {
    let stop: (() => void) | null = null
    const onVisibility = (): void => {
      if (page.hidden) {
        stop?.()
        stop = null
      } else {
        stop ??= start()
      }
    }
    page.addEventListener('visibilitychange', onVisibility)
    onVisibility()
    return () => {
      page.removeEventListener('visibilitychange', onVisibility)
      stop?.()
    }
  }
  return {
    fetchStatus: userId => presence.fetchStatus(userId),
    fetchPresence: userId => presence.fetchPresence(userId),
    saveStatus: (text, preset) => presence.saveStatus(text, preset),
    savePreset: preset => presence.savePreset(preset),
    syncDoNotDisturb: isOn => presence.syncDoNotDisturb(isOn),
    subscribeShown: (userId, options) =>
      whileVisible(() => presence.subscribeShown(userId, options)),
    subscribeFocus: () => presence.subscribeFocus(),
    subscribe: listener => {
      let blur: (() => void) | null = null
      const onFocus = (): void => {
        blur ??= presence.subscribeFocus()
      }
      const onBlur = (): void => {
        blur?.()
        blur = null
      }
      win.addEventListener('focus', onFocus)
      win.addEventListener('blur', onBlur)
      if (page.hasFocus()) onFocus()
      const unsubscribe = whileVisible(() => presence.subscribe(listener))
      return () => {
        win.removeEventListener('focus', onFocus)
        win.removeEventListener('blur', onBlur)
        unsubscribe()
        onBlur()
      }
    }
  }
}
