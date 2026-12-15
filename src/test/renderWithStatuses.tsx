import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryPresence } from '@/test/fakes/InMemoryPresence'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { ChatAppProvider } from '@/ui/chatAppContext'

/**
 * Renders `ui` as @me:localhost in a ChatApp whose presence reads `statuses`
 * (user id to status_msg). Used by the specs of the status emoji (2026-12-15).
 */
export function renderWithStatuses(
  ui: ReactElement,
  statuses: Record<string, string>,
  repository = new InMemoryChatRepository({}),
  roomManagement = new InMemoryRoomManagement()
): InMemoryPresence {
  const presence = new InMemoryPresence()
  for (const [userId, status] of Object.entries(statuses))
    presence.statuses.set(userId, status)
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    presence
  })
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider
        value={{ app, accountKey: '@me:localhost', userId: '@me:localhost' }}
      >
        {ui}
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return presence
}
