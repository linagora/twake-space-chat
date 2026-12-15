import { createContext, useContext, useSyncExternalStore } from 'react'

import {
  connectSpaceOverlay,
  overlayRegionMessage,
  useMediaQuery,
  useTheme,
  type SpaceOverlay
} from '@linagora/twake-mui'

import { INTENTS_PATH } from '@/app/embedSignIn'

export const IntentCallOverlay = createContext<SpaceOverlay | null>(null)
const noBody = (): null => null
const noSubscription = (): (() => void) => () => undefined

/** Keep the caller's default dialog placement when Calendar has no overlay. */
export function useIntentCallOverlay():
  { container: HTMLElement; fullScreen: boolean } | undefined {
  const overlay = useContext(IntentCallOverlay)
  const body = useSyncExternalStore(
    overlay?.subscribe ?? noSubscription,
    overlay?.getBody ?? noBody
  )
  const viewport = body?.ownerDocument.defaultView
  const theme = useTheme()
  const fullScreen = useMediaQuery(theme.breakpoints.down('md'), {
    matchMedia: viewport?.matchMedia.bind(viewport)
  })
  return body ? { container: body, fullScreen } : undefined
}

/** Calendar frames a sibling overlay so call setup can cover Calendar. */
export function connectIntentCallOverlay(): SpaceOverlay | null {
  if (
    window.location.pathname !== INTENTS_PATH ||
    !window.name.startsWith('twake-calendar-chat-') ||
    !document.referrer
  ) {
    return null
  }
  const parentOrigin = new URL(document.referrer).origin
  return connectSpaceOverlay(region => {
    window.parent.postMessage(overlayRegionMessage(region), parentOrigin)
  })
}
