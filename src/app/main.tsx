// eslint-disable-next-line import/order -- side-effect stylesheet, first
import '@linagora/twake-css/dist/utils.css'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode, useEffect, type ReactElement, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

import {
  overlayThemeOptions,
  SpaceOverlayProvider,
  TwakeMuiThemeProvider
} from '@linagora/twake-mui'

import { DensityProvider } from '@/ds/Density/Density'
import { isMiniVideoSrc } from '@/ds/VideoPreview/MiniPlayer'
import { App } from '@/ui/App'
import { CrashScreen, RootErrorBoundary } from '@/ui/RootErrorBoundary'
import { useDisplayPreferences, useHighContrast } from '@/ui/displayPreferences'
import {
  connectIntentCallOverlay,
  IntentCallOverlay
} from '@/ui/intentCallOverlay'
import { revokeMediaUrls } from '@/ui/revokeMediaUrls'
import { followSystemByDefault } from '@/ui/useThemeMode'

import { loadConfig, readSentry, type AppConfig } from './config'
import { isEmbedded, relayEmbedCallback } from './embedSignIn'
import { startErrorReporting } from './errorReporting'
import { I18nProvider } from './i18n'
import { findPreferredLanguage } from './languages'
import { SessionProvider } from './session'
import { TextScale } from './textScale'
import { ACCESSIBLE_THEME, withThemeOptions } from './theme'
import { connectChatOverlay, connectTwakeSpace } from './twakeSpace'

if (relayEmbedCallback()) await new Promise(() => undefined)
followSystemByDefault()
const sentryChunk = readSentry(window)
  ? import('@/adapters/sentry/SentryReporting')
  : null
sentryChunk?.catch(() => undefined)
connectTwakeSpace()
if (isEmbedded()) document.documentElement.dataset.embedded = ''
const intentCallOverlay = connectIntentCallOverlay()
const overlay = isEmbedded() && !intentCallOverlay ? connectChatOverlay() : null
const theme =
  overlay === null
    ? ACCESSIBLE_THEME
    : withThemeOptions(ACCESSIBLE_THEME, overlayThemeOptions(overlay))
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } }
})
revokeMediaUrls(queryClient.getQueryCache(), isMiniVideoSrc)

function Shell({ children }: { children: ReactNode }): ReactElement {
  const { language, wallpaper, grayscale, textSize } = useDisplayPreferences()
  const highContrast = useHighContrast()
  const lang =
    language === 'auto' ? findPreferredLanguage(navigator.language) : language
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  useEffect(() => {
    const root = document.documentElement.dataset
    if (!isEmbedded()) root.wallpaper = highContrast ? 'none' : wallpaper
    if (highContrast) root.contrast = 'more'
    else delete root.contrast
    if (grayscale) root.grayscale = ''
    else delete root.grayscale
    root.textSize = textSize
  }, [wallpaper, grayscale, textSize, highContrast])
  return (
    <TwakeMuiThemeProvider themeOptions={theme}>
      <TextScale size={textSize}>
        <SpaceOverlayProvider overlay={overlay}>
          <IntentCallOverlay.Provider value={intentCallOverlay}>
            <I18nProvider lang={lang}>{children}</I18nProvider>
          </IntentCallOverlay.Provider>
        </SpaceOverlayProvider>
      </TextScale>
    </TwakeMuiThemeProvider>
  )
}

function Root({ config }: { config: AppConfig }): ReactElement {
  const { density } = useDisplayPreferences()
  return (
    <Shell>
      <RootErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <SessionProvider config={config}>
            <DensityProvider compact={density === 'compact'}>
              <App config={config} />
            </DensityProvider>
          </SessionProvider>
        </QueryClientProvider>
      </RootErrorBoundary>
    </Shell>
  )
}

const container = document.getElementById('root')
if (!container) throw new Error('Root element #root not found')

const SENTRY_WAIT_MS = 3_000

async function startApp(page: HTMLElement, config: AppConfig): Promise<void> {
  const errorHandlers = await Promise.race([
    startErrorReporting(
      config.sentry,
      sentryChunk ? () => sentryChunk : undefined
    ),
    new Promise<null>(resolve => {
      setTimeout(() => {
        resolve(null)
      }, SENTRY_WAIT_MS)
    })
  ])
  createRoot(page, errorHandlers ?? {}).render(
    <StrictMode>
      <Root config={config} />
    </StrictMode>
  )
}

async function boot(page: HTMLElement): Promise<void> {
  let config: AppConfig
  try {
    config = await loadConfig()
  } catch (error) {
    console.warn('config.json did not answer', (error as Error).name)
    const failed = createRoot(page)
    const retry = async (): Promise<void> => {
      const answered = await loadConfig().catch((retryError: unknown) => {
        console.warn('config.json did not answer', (retryError as Error).name)
        throw retryError
      })
      failed.unmount()
      await startApp(page, answered)
    }
    failed.render(
      <Shell>
        <CrashScreen onRetry={retry} />
      </Shell>
    )
    return
  }
  await startApp(page, config)
}

await boot(container)
