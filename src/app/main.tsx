// eslint-disable-next-line import/order -- side-effect stylesheet, first
import '@linagora/twake-css/dist/utils.css'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  lazy,
  StrictMode,
  Suspense,
  useEffect,
  type ReactElement,
  type ReactNode
} from 'react'
import { createRoot } from 'react-dom/client'

import {
  overlayThemeOptions,
  SpaceOverlayProvider,
  TwakeMuiThemeProvider
} from '@linagora/twake-mui'

import { followSystemByDefault } from '@/adapters/browser/followSystemTheme'
import { hasKnownDevice } from '@/adapters/browser/knownDevice'
import { fetchWorkerFiles } from '@/adapters/browser/workerFiles'
import { DensityProvider } from '@/ds/Density/Density'
import { isMiniVideoSrc } from '@/ds/VideoPreview/miniVideo'
import { App } from '@/ui/App'
import { CrashScreen, RootErrorBoundary } from '@/ui/RootErrorBoundary'
import { useDisplayPreferences, useHighContrast } from '@/ui/displayPreferences'
import { revokeMediaUrls } from '@/ui/revokeMediaUrls'
import { preloadSignedIn } from '@/ui/signedInPanel'

import { loadConfig, readSentry, type AppConfig } from './config'
import { isEmbedded, isSpaceEmbed, relayEmbedCallback } from './embedSignIn'
import { startErrorReporting } from './errorReporting'
import { I18nProvider } from './i18n'
import { CALLBACK_PATH, SessionProvider } from './session'
import { connectSharedSession } from './sharedSession'
import {
  findHostLanguage,
  isHosted,
  isTeamsTab,
  relayTeamsWindow,
  stayAboveTeamsKeyboard,
  startTeamsTab,
  withTeamsTenant
} from './teamsTab'
import { TextScale } from './textScale'
import { ACCESSIBLE_THEME, withThemeOptions } from './theme'
import { connectChatOverlay, connectTwakeSpace } from './twakeSpace'

if (relayEmbedCallback() || (await relayTeamsWindow())) {
  await new Promise(() => undefined)
}
await startTeamsTab()
if (
  hasKnownDevice() ||
  window.location.pathname === CALLBACK_PATH ||
  isHosted()
) {
  preloadSignedIn()
  void fetchWorkerFiles()
  // The worker loads beside the settings: the accounts wait for both
  connectSharedSession()
}
followSystemByDefault()
const sentryChunk = readSentry(window)
  ? import('@/adapters/sentry/SentryReporting')
  : null
sentryChunk?.catch(() => undefined)
if (isTeamsTab()) {
  document.documentElement.dataset.teamsTab = ''
  void stayAboveTeamsKeyboard()
} else connectTwakeSpace()
if (isEmbedded()) document.documentElement.dataset.embedded = ''
const overlay = isSpaceEmbed() ? connectChatOverlay() : null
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
  const lang = language === 'auto' ? findHostLanguage() : language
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
          <I18nProvider lang={lang}>{children}</I18nProvider>
        </SpaceOverlayProvider>
      </TextScale>
    </TwakeMuiThemeProvider>
  )
}

const TeamsTenantScreen = lazy(() =>
  import('@/ui/TeamsTenantScreen').then(module => ({
    default: module.TeamsTenantScreen
  }))
)

function Root({ config }: { config: AppConfig }): ReactElement {
  const { density } = useDisplayPreferences()
  return (
    <Shell>
      <RootErrorBoundary>
        {config.teamsTenant?.isServed === false ? (
          <Suspense>
            <TeamsTenantScreen config={config} />
          </Suspense>
        ) : (
          <QueryClientProvider client={queryClient}>
            <SessionProvider config={config}>
              <DensityProvider compact={density === 'compact'}>
                <App config={config} />
              </DensityProvider>
            </SessionProvider>
          </QueryClientProvider>
        )}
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

async function loadSettings(): Promise<AppConfig> {
  try {
    return await withTeamsTenant(await loadConfig())
  } catch (error) {
    console.warn('The settings of the page did not answer', error)
    throw error
  }
}

async function boot(page: HTMLElement): Promise<void> {
  let config: AppConfig
  try {
    config = await loadSettings()
  } catch {
    const failed = createRoot(page)
    const retry = async (): Promise<void> => {
      const answered = await loadSettings()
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
