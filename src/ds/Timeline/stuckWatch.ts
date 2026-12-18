import { type RefObject } from 'react'

export const AT_BOTTOM_PX = 16

/** Quiet time after the last resize before the view is judged stuck. */
const QUIET_MS = 1000

export type StuckTrigger = 'resize' | 'visible' | 'focus'

/** True when the list believes it is at the bottom but the view is above it. */
function isStuck(element: HTMLElement, atBottom: RefObject<boolean>): boolean {
  return (
    atBottom.current &&
    element.clientHeight > 0 &&
    element.scrollHeight - element.scrollTop - element.clientHeight >=
      AT_BOTTOM_PX
  )
}

/**
 * Puts a list back at its bottom when it thinks it is there but is not, and
 * says so through `onStuck`. Checked when the tab shows again, when the window
 * gets the focus, and once the list has been quiet for QUIET_MS after a resize:
 * content-visibility makes brief gaps normal while it is still settling.
 * Returns `afterResize` (call at each resize) and `stop` (call on unmount).
 * Used by: Timeline.
 */
export function watchStuck(
  element: HTMLElement,
  atBottom: RefObject<boolean>,
  pin: (element: HTMLElement) => void,
  onStuck: () => ((trigger: StuckTrigger) => void) | undefined
): { afterResize: () => void; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined
  const heal = (trigger: StuckTrigger): void => {
    if (!isStuck(element, atBottom)) return
    pin(element)
    onStuck()?.(trigger)
  }
  const onVisible = (): void => {
    if (document.visibilityState === 'visible') heal('visible')
  }
  const onFocus = (): void => {
    heal('focus')
  }
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('focus', onFocus)
  return {
    afterResize: () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        heal('resize')
      }, QUIET_MS)
    },
    stop: () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onFocus)
    }
  }
}
