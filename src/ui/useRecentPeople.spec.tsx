/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { type ReactNode } from 'react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { aRoom } from '@/test/builders'

import { chatKeys } from './queries'
import { useRecentPeople } from './useContactChoices'

const mockApp = { rooms: { fetchRoomList: () => Promise.resolve([]) } }
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: mockApp,
    accountKey: 'account',
    userId: '@me:x'
  })
}))

const dm = (
  userId: string,
  name: string,
  isPeerGone = false
): RoomListEntry => ({
  room: aRoom({
    id: `!${name}:x`,
    name,
    kind: 'direct',
    directUserId: userId,
    isPeerGone
  }),
  unread: { unreadCount: 0, mentionCount: 0 },
  lastActivityAt: 1,
  lastMessage: null,
  notificationLevel: 'all'
})

describe('useRecentPeople', () => {
  it('never offers a person whose account is gone', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } }
    })
    client.setQueryData(chatKeys.rooms('account'), [
      dm('@ann:x', 'Ann'),
      dm('@gone:x', 'Gone', true)
    ])
    const { result } = renderHook(() => useRecentPeople(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      )
    })

    await waitFor(() => {
      expect(result.current.map(person => person.displayName)).toEqual(['Ann'])
    })
  })
})
