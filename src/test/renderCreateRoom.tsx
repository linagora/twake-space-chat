import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Contact } from '@/domain/contact'
import { NO_PERMISSIONS } from '@/domain/roomManagement'
import { ChatAppProvider } from '@/ui/chatAppContext'

import { aRoom } from './builders'
import { InMemoryChatRepository } from './fakes/InMemoryChatRepository'
import { InMemoryDirectory } from './fakes/InMemoryDirectory'
import { InMemoryEncryption } from './fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from './fakes/InMemoryRoomManagement'
import { chatPorts } from './fakes/chatPorts'
import { renderWithTheme } from './renderWithTheme'

export const ALPHA = '!alpha:localhost'

export function aPerson(userId: string, displayName: string): Contact {
  return {
    userId,
    displayName,
    firstName: null,
    lastName: null,
    emails: [],
    phones: [],
    avatarUrl: null
  }
}

/**
 * Renders the Create form of a screen in the app of the in-memory fakes:
 * « Alpha », a space the user may add to, and the contacts given.
 */
export function renderCreateRoom(
  ui: ReactElement,
  options: { contacts?: Contact[]; management?: InMemoryRoomManagement } = {}
): InMemoryRoomManagement {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
  const management = options.management ?? new InMemoryRoomManagement()
  management.permissions.set(ALPHA, { ...NO_PERMISSIONS, canAddChildren: true })
  const app = createChatApp({
    ...chatPorts(
      new InMemoryChatRepository({
        rooms: [
          aRoom({ id: ALPHA, name: 'Alpha', isSpace: true }),
          // A space the user may not add to
          aRoom({ id: '!beta:localhost', name: 'Beta', isSpace: true })
        ],
        messages: {}
      })
    ),
    roomManagement: management,
    directory: new InMemoryDirectory({ contacts: options.contacts ?? [] }),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ChatAppProvider
          value={{ app, accountKey: '@a:localhost', userId: '@me:test' }}
        >
          {ui}
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return management
}
