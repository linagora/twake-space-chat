/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { ChatAppProvider } from './chatAppContext'
import {
  readDisplayPreferences,
  saveDisplayPreferences
} from './displayPreferences'
import { SharedLanguage } from './sharedLanguage'

/** Shows `SharedLanguage` for a user whose common settings hold `language`. */
function renderWith(language: string | null | (() => string | null)): void {
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    userSettings: {
      fetchSettings: () =>
        Promise.resolve({
          theme: null,
          language: typeof language === 'function' ? language() : language
        })
    }
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider
        value={{
          app,
          accountKey: '@alice:localhost',
          userId: '@alice:localhost'
        }}
      >
        <SharedLanguage />
      </ChatAppProvider>
    </QueryClientProvider>
  )
}

describe('SharedLanguage', () => {
  afterEach(() => {
    localStorage.clear()
  })

  it('puts the shared language over the one of the device, which comes back once it is removed', async () => {
    saveDisplayPreferences({ language: 'de' })

    renderWith('fr-FR')
    await waitFor(() => {
      expect(readDisplayPreferences().language).toBe('fr')
    })

    renderWith(null)
    await waitFor(() => {
      expect(readDisplayPreferences().language).toBe('de')
    })
  })

  it('follows a change of the common settings once the tab is shown again', async () => {
    let shared = 'fr'
    renderWith(() => shared)
    await waitFor(() => {
      expect(readDisplayPreferences().language).toBe('fr')
    })

    shared = 'es'
    window.dispatchEvent(new Event('visibilitychange'))

    await waitFor(() => {
      expect(readDisplayPreferences().language).toBe('es')
    })
  })

  it('keeps the language of the device when Chat lacks the shared one', async () => {
    saveDisplayPreferences({ language: 'it' })

    renderWith('ja')
    await new Promise(resolve => setTimeout(resolve, 50))

    expect(readDisplayPreferences().language).toBe('it')
  })
})
