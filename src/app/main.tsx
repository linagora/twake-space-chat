// eslint-disable-next-line import/order -- side-effect stylesheet, first
import '@linagora/twake-css/dist/utils.css'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode, useEffect, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'

import {
  overlayThemeOptions,
  SpaceOverlayProvider,
  TwakeMuiThemeProvider
} from '@linagora/twake-mui'

import { DensityProvider } from '@/ds/Density/Density'
import { isMiniVideoSrc } from '@/ds/VideoPreview/MiniPlayer'
import { App } from '@/ui/App'
import { RootErrorBoundary } from '@/ui/RootErrorBoundary'
import { useDisplayPreferences, useHighContrast } from '@/ui/displayPreferences'
import { revokeMediaUrls } from '@/ui/revokeMediaUrls'
import { followSystemByDefault } from '@/ui/useThemeMode'

import { loadConfig } from './config'
import { isEmbedded, relayEmbedCallback } from './embedSignIn'
import { startErrorReporting } from './errorReporting'
import { I18nProvider } from './i18n'
import { findPreferredLanguage } from './languages'
import { SessionProvider } from './session'
import { TextScale } from './textScale'
import { ACCESSIBLE_THEME, withThemeOptions } from './theme'
import { connectChatOverlay, connectTwakeSpace } from './twakeSpace'

// The popup or hidden frame of a sign-in in Twake Space hands its answer
// over, and the app does not start in it.
// ponytail: a popup that may not close itself (a Cross-Origin-Opener-Policy
// of the identity provider cut it from its opener) stays blank; add a
// « you can close this window » text if users report it
if (relayEmbedCallback()) await new Promise(() => undefined)
followSystemByDefault()
// The Sentry chunk downloads while config.json does: the DSN only decides
// whether it is used. Without a DSN it is fetched for nothing
const sentryChunk = import('@/adapters/sentry/SentryReporting')
// A chunk that fails is read (and warned about) by startErrorReporting
sentryChunk.catch(() => undefined)
const config = await loadConfig()
// Framed by Twake Space: the contract of ADR 010 (history, sign-in, overlay)
connectTwakeSpace()
// The room is a part of Space there: no wallpaper of Twake Chat (D99)
if (isEmbedded()) document.documentElement.dataset.embedded = ''
// Its dialogs cover the page of Twake Space, on the overlay it frames (D111)
const overlay = isEmbedded() ? connectChatOverlay() : null
const theme =
  overlay === null
    ? ACCESSIBLE_THEME
    : withThemeOptions(ACCESSIBLE_THEME, overlayThemeOptions(overlay))
const errorHandlers = await startErrorReporting(
  config.sentry,
  () => sentryChunk
)
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } }
})
// A media leaves memory with its query (the corner player keeps its own)
revokeMediaUrls(queryClient.getQueryCache(), isMiniVideoSrc)

function Root(): ReactElement {
  // The language chosen in the settings, or the one of the browser
  const { language, wallpaper, grayscale, textSize, density } =
    useDisplayPreferences()
  const highContrast = useHighContrast()
  const lang =
    language === 'auto' ? findPreferredLanguage(navigator.language) : language
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  // The wallpaper and the greys of the settings (D261); none inside Space (D99)
  useEffect(() => {
    const root = document.documentElement.dataset
    // High contrast: the plain paper, whatever the wallpaper chosen (#724)
    if (!isEmbedded()) root.wallpaper = highContrast ? 'none' : wallpaper
    if (highContrast) root.contrast = 'more'
    else delete root.contrast
    if (grayscale) root.grayscale = ''
    else delete root.grayscale
    // Read by the tests; the size itself is in the theme (TextScale)
    root.textSize = textSize
  }, [wallpaper, grayscale, textSize, highContrast])
  return (
    <TwakeMuiThemeProvider themeOptions={theme}>
      <TextScale size={textSize}>
        <SpaceOverlayProvider overlay={overlay}>
          <I18nProvider lang={lang}>
            <RootErrorBoundary>
              <QueryClientProvider client={queryClient}>
                <SessionProvider config={config}>
                  <DensityProvider compact={density === 'compact'}>
                    <App config={config} />
                  </DensityProvider>
                </SessionProvider>
              </QueryClientProvider>
            </RootErrorBoundary>
          </I18nProvider>
        </SpaceOverlayProvider>
      </TextScale>
    </TwakeMuiThemeProvider>
  )
}

const container = document.getElementById('root')
if (!container) throw new Error('Root element #root not found')
createRoot(container, errorHandlers ?? {}).render(
  <StrictMode>
    <Root />
  </StrictMode>
)
