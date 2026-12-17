/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { FolderPage } from './FolderPage'
import { ChatAppProvider } from './chatAppContext'

/*
 * Emil audit, 2026-12-03 (layout-shift): the line under the name of a folder
 * is reserved, so that « A folder with this name already exists. » never pushes the
 * emoji, the kinds and the chats down while the user types.
 */
const app = createChatApp({
  ...chatPorts(new InMemoryChatRepository({})),
  roomManagement: new InMemoryRoomManagement(),
  encryption: new InMemoryEncryption({ validKey: 'k' }),
  verification: new InMemoryEncryption({ validKey: 'k' }),
  analytics: new InMemoryAnalytics()
})

describe('FolderPage, the name of the folder', () => {
  it('has a place for its error before the name is taken, and says it in that place', () => {
    renderWithTheme(
      <I18nProvider lang="en">
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
            <FolderPage
              entries={[]}
              folders={[{ name: 'Work', include: [], exclude: [] }]}
              onClose={jest.fn()}
            />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    )
    const field = screen.getByTestId('folder-name')
    const placeId = field.getAttribute('aria-describedby')

    // Reserved: there before any error, empty of words
    expect(placeId).not.toBeNull()
    const place = document.getElementById(placeId ?? '')
    expect(place).not.toBeNull()
    expect(
      screen.queryByText('A folder with this name already exists.')
    ).toBeNull()

    fireEvent.change(field, { target: { value: 'Work' } })

    expect(field.getAttribute('aria-describedby')).toBe(placeId)
    expect(place?.textContent).toBe('A folder with this name already exists.')
  })
})
