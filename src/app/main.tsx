// eslint-disable-next-line import/order -- side-effect stylesheet, first
import '@linagora/twake-css/dist/utils.css'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'
import '@linagora/twake-css/dist/utils.css'

import { App } from '@/ui/App'

import { readConfig } from './config'
import { I18nProvider } from './i18n'
import { findPreferredLanguage } from './languages'
import { SessionProvider } from './session'

const config = readConfig()
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } }
})

function Root(): ReactElement {
  return (
    <TwakeMuiThemeProvider>
      <I18nProvider lang={findPreferredLanguage(navigator.language)}>
        <QueryClientProvider client={queryClient}>
          <SessionProvider config={config}>
            <App config={config} />
          </SessionProvider>
        </QueryClientProvider>
      </I18nProvider>
    </TwakeMuiThemeProvider>
  )
}

const container = document.getElementById('root')
if (!container) throw new Error('Root element #root not found')
createRoot(container).render(
  <StrictMode>
    <Root />
  </StrictMode>
)
