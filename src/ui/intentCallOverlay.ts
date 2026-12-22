import { createContext, useContext } from 'react'

export interface IntentCallOverlayTarget {
  container: HTMLElement
  fullScreen: boolean
}

export const IntentCallOverlay = createContext<
  IntentCallOverlayTarget | undefined
>(undefined)

/** Keep the caller's default dialog placement when Calendar has no overlay. */
export function useIntentCallOverlay(): IntentCallOverlayTarget | undefined {
  return useContext(IntentCallOverlay)
}
