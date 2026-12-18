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

export function keepWindow(rect: WindowRect): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rect))
  } catch {
    // ponytail: no storage: the place lasts as long as the page
  }
}
