/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { readFileSync, readdirSync } from 'fs'
import { join } from 'path'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { AnalyticsConsentBar } from './AnalyticsConsentBar'
import { ChatAppProvider } from './chatAppContext'

/*
 * Need of 2026-11-18 (Clément, option b of D40): the consent covers the usage
 * measurement alone; the errors leave without it. One text, one setting.
 */

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', key: 'k' })
}))

beforeAll(() => {
  // jsdom has none; the bar measures itself with one
  global.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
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
  it('speaks of the usage measurement alone, whatever scope an old config gave', async () => {
    renderBar({ consentScope: 'both' })

    expect(await screen.findByText('analytics.text')).toBeTruthy()
    expect(screen.queryByText('analytics.textBoth')).toBeNull()
    expect(screen.queryByText('analytics.textErrors')).toBeNull()
  })
})

describe('the texts of the consent', () => {
  const dir = join(__dirname, '..', 'locales')

  it.each(readdirSync(dir).filter(file => file.endsWith('.json')))(
    '%s has no text for the error reports',
    file => {
      const analytics = (
        JSON.parse(readFileSync(join(dir, file), 'utf8')) as {
          analytics: Record<string, string>
        }
      ).analytics

      expect(analytics).not.toHaveProperty('textErrors')
      expect(analytics).not.toHaveProperty('textBoth')
      expect(analytics).not.toHaveProperty('settingErrors')
      expect(analytics).not.toHaveProperty('settingBoth')
    }
  )
})
