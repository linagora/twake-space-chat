/** @jest-environment jsdom */
import { getContrastRatio } from '@mui/material/styles'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { NO_PERMISSIONS } from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { PAGE_COLORS, PageStyleSettings } from './PageSettings'
import { ChatAppProvider } from './chatAppContext'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!page:localhost'

function setup(canEditSettings: boolean): { rooms: InMemoryRoomManagement } {
  const rooms = new InMemoryRoomManagement()
  rooms.permissions.set(ROOM, { ...NO_PERMISSIONS, canEditSettings })
  rooms.pageStyles.set(ROOM, { coverUrl: null, accentColor: '#273891' })
  const app = createChatApp({
    ...chatPorts(
      new InMemoryChatRepository({
        rooms: [
          aRoom({
            id: ROOM,
            isPage: true,
            isWorldReadable: true,
            isOpenToAll: true,
            hasPublicPage: true
          })
        ]
      })
    ),
    roomManagement: rooms,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider
        value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
      >
        <PageStyleSettings roomId={ROOM} />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return { rooms }
}

describe('PageStyleSettings (D350)', () => {
  it('saves the colour of a dot at once and ticks it', async () => {
    const { rooms } = setup(true)
    // The colour saved before is the one ticked
    await waitFor(() => {
      expect(
        screen.getByTestId('page-color-1').getAttribute('aria-checked')
      ).toBe('true')
    })

    fireEvent.click(screen.getByTestId('page-color-3'))

    await waitFor(() => {
      expect(rooms.pageStyles.get(ROOM)?.accentColor).toBe('#006BD8')
    })
    await waitFor(() => {
      expect(
        screen.getByTestId('page-color-3').getAttribute('aria-checked')
      ).toBe('true')
    })
    expect(
      screen.getByTestId('page-color-1').getAttribute('aria-checked')
    ).toBe('false')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('offers only colours under which the white text of the page is legible', () => {
    for (const color of PAGE_COLORS) {
      expect(getContrastRatio(color, '#fff')).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('offers only the colour, no title, help or cover (D360)', async () => {
    setup(true)
    await screen.findByTestId('page-color')
    expect(screen.queryByText('page.help')).toBeNull()
    expect(screen.queryByText('page.cover')).toBeNull()
    expect(screen.getAllByRole('radio')).toHaveLength(PAGE_COLORS.length)
  })

  it('is not there for whoever may not change the settings', async () => {
    setup(false)
    await waitFor(() => {
      expect(screen.queryByTestId('page-style')).toBeNull()
    })
  })
})
