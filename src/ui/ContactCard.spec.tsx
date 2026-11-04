/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ContactCard } from './ContactCard'
import { ChatAppProvider } from './chatAppContext'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

describe('ContactCard', () => {
  it('puts « Send an e-mail » at the right, on a line under the address and its copy', () => {
    const app = createChatApp({
      ...chatPorts(new InMemoryChatRepository({})),
      roomManagement: new InMemoryRoomManagement(),
      encryption: new InMemoryEncryption({ validKey: 'k' }),
      verification: new InMemoryEncryption({ validKey: 'k' }),
      analytics: new InMemoryAnalytics()
    })
    renderWithTheme(
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider
          value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
        >
          <ContactCard
            userId="@bob:localhost"
            person={{
              userId: '@bob:localhost',
              displayName: 'Bob',
              firstName: 'Bob',
              lastName: '',
              avatarUrl: null,
              emails: ['bob@example.org'],
              phones: []
            }}
          />
        </ChatAppProvider>
      </QueryClientProvider>
    )

    const send = screen.getByTestId('profile-email-send')
    const line = send.parentElement as HTMLElement
    expect(getComputedStyle(line).justifyContent).toBe('flex-end')
    expect(line.textContent).not.toContain('bob@example.org')
    // The address and its copy stay together, above it
    const address = screen.getByText('bob@example.org')
    expect(address.parentElement?.querySelector('button')).not.toBeNull()
    expect(address.parentElement?.contains(send)).toBe(false)
  })
})
