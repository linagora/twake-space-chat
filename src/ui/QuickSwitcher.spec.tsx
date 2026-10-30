/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { aRoom } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'

import { QuickSwitcher } from './QuickSwitcher'
import { chatKeys } from './queries'

// react-router 8 is ES modules only, which Jest cannot run as CommonJS
const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/rooms/!other', search: '', state: null }),
  useNavigate: () => mockNavigate
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
const mockApp = {
  tracking: { trackUiAction: () => undefined },
  messages: { searchAllMessages: () => Promise.resolve([]) },
  rooms: {
    fetchRoomList: () => Promise.resolve([]),
    fetchPublicRooms: () => Promise.resolve([])
  }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account' })
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))

const entry: RoomListEntry = {
  room: aRoom({ id: '!general', name: 'General' }),
  unread: { unreadCount: 0, mentionCount: 0 },
  lastActivityAt: 1,
  lastMessage: null,
  notificationLevel: 'all'
}

describe('QuickSwitcher', () => {
  it('opens a room picked with the keyboard to write in it (D509)', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } }
    })
    client.setQueryData(chatKeys.rooms('account'), [entry])
    renderWithTheme(
      <QueryClientProvider client={client}>
        <QuickSwitcher />
      </QueryClientProvider>
    )

    act(() => {
      fireEvent.keyDown(document, { key: 'k', metaKey: true })
    })
    await screen.findByTestId('switcher-option')
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })

    // ChatPane reads it: the caret goes to the message field, not the title
    await act(() => Promise.resolve())
    expect(mockNavigate).toHaveBeenCalledWith('/rooms/!general', {
      state: { compose: true }
    })
  })
})
