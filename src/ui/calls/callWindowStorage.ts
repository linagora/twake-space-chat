// Where and how large the window of the call was left (D571), kept by the
// browser: the window of the page opens there, the window out of the tab at
// its size.
import {
  defaultCallWindow,
  fitWindow,
  parseCallWindow,
  type WindowRect
} from '@/domain/callWindow'

const STORAGE_KEY = 'twake-chat:call-window'

export const screenSize = (): { width: number; height: number } => ({
  width: window.innerWidth,
  height: window.innerHeight
})

/**
 * The window of the call as the user left it, whole on the screen; the
 * default place the first time. Used by: FloatingCall, PipCall.
 */
export function readWindow(): WindowRect {
  let stored: string | null = null
  try {
    stored = localStorage.getItem(STORAGE_KEY)
  } catch {
    // ponytail: no storage (a private window): the window starts in its place
  }
  const rect = parseCallWindow(stored)
  return rect ? fitWindow(rect, screenSize()) : defaultCallWindow(screenSize())
}

/** Keeps the place of the window for the next call. Used by: FloatingCall. */
export function keepWindow(rect: WindowRect): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rect))
  } catch {
    // ponytail: no storage: the place lasts as long as the page
  }
}
