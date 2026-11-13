/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { type ReactNode } from 'react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type Contact } from '@/domain/contact'
import { aRoom } from '@/test/builders'

import { chatKeys } from './queries'
import { contactSearchKey, useContactChoices } from './useContactChoices'

const mockApp = {
  rooms: { fetchRoomList: () => Promise.resolve([]) },
  contacts: {
    fetchAddressBook: () => Promise.resolve([]),
    searchContacts: () => Promise.resolve([])
  }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: mockApp,
    accountKey: 'account',
    userId: '@me:x'
  })
}))

const person = (userId: string, displayName: string): Contact => ({
  userId,
  displayName,
  firstName: null,
  lastName: null,
  emails: [],
  phones: [],
  avatarUrl: null
})

const dm = (userId: string, isPeerGone: boolean): RoomListEntry => ({
  room: aRoom({
    id: `!dm-${userId}`,
    name: userId,
    kind: 'direct',
    directUserId: userId,
    isPeerGone
  }),
  unread: { unreadCount: 0, mentionCount: 0 },
  lastActivityAt: 1,
  lastMessage: null,
  notificationLevel: 'all'
})

function choicesFor(
  book: Contact[],
  found: Contact[],
  rooms: RoomListEntry[]
): () => string[] {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  client.setQueryData(chatKeys.rooms('account'), rooms)
  client.setQueryData(chatKeys.addressBook('account'), book)
  client.setQueryData(contactSearchKey('account', 'an'), found)
  const { result } = renderHook(() => useContactChoices('an'), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )
  })
  return () => result.current.map(({ userId }) => userId)
}

describe('useContactChoices, a person whose account is gone (D673)', () => {
  const ann = person('@ann:x', 'Ann')
  const gone = person('@gone-an:x', 'Gone An')

  it('does not offer her from the address book', async () => {
    const ids = choicesFor([ann, gone], [], [dm('@gone-an:x', true)])

    await waitFor(() => {
      expect(ids()).toContain('@ann:x')
    })
    expect(ids()).toEqual(['@ann:x'])
  })

  it('does not offer her from the directory search', async () => {
    const ids = choicesFor([], [ann, gone], [dm('@gone-an:x', true)])

    await waitFor(() => {
      expect(ids()).toContain('@ann:x')
    })
    expect(ids()).toEqual(['@ann:x'])
  })

  it('still offers a person with a live direct room, or none', async () => {
    const ids = choicesFor([ann], [gone], [dm('@gone-an:x', false)])

    await waitFor(() => {
      expect(ids()).toEqual(['@ann:x', '@gone-an:x'])
    })
  })

  it('still offers her when she also has a live direct room (D357)', async () => {
    const ids = choicesFor(
      [ann, gone],
      [],
      [
        dm('@gone-an:x', true),
        {
          ...dm('@gone-an:x', false),
          room: aRoom({
            id: '!live',
            name: 'Gone An',
            kind: 'direct',
            directUserId: '@gone-an:x',
            isPeerGone: false
          })
        }
      ]
    )

    await waitFor(() => {
      expect(ids()).toEqual(['@ann:x', '@gone-an:x'])
    })
  })
})
