/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { AnalyticsConsentBar } from './AnalyticsConsentBar'
import { ChatAppProvider } from './chatAppContext'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', key: 'k' })
}))

beforeAll(() => {
  global.ResizeObserver = class {
    observe = jest.fn()
    unobserve = jest.fn()
    disconnect = jest.fn()
  }
})

function renderBar(extra: object): void {
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    consentStore: {
      read: () => Promise.resolve(null),
      write: () => Promise.resolve()
    },
    ...extra
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider value={{ app, accountKey: '@a:hs', userId: '@a:hs' }}>
        <AnalyticsConsentBar />
      </ChatAppProvider>
    </QueryClientProvider>
  )
}

describe('the consent bar', () => {
  it('speaks of the usage measurement alone', async () => {
    renderBar({})

    expect(await screen.findByText('analytics.text')).toBeTruthy()
  })
})
