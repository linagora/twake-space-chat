/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { type ReactElement, type ReactNode } from 'react'

import { type UnreadCount } from '@/domain/readState'
import { aRoom } from '@/test/builders'

import { addOtherAccounts, useAccountsUnread } from './accounts'

// D945: what waits in a supervised bot account is not the owner's: it adds to
// neither the title and the favicon of the tab, nor the badges, nor the
// counts of the account switcher (the owner reads the bot when they open it).
interface FakeAccount {
  userId: string
  accountKey: string
  homeserverUrl: string
  platform: null
  isSupervised: boolean
  app: {
    rooms: {
      fetchRoomList: () => Promise<
        { room: ReturnType<typeof aRoom>; unread: UnreadCount }[]
      >
    }
  }
}
const accountOf = (
  userId: string,
  unreadCount: number,
  isSupervised = false
): FakeAccount => ({
  userId,
  accountKey: userId,
  homeserverUrl: 'https://hs.test',
  platform: null,
  isSupervised,
  app: {
    rooms: {
      fetchRoomList: () =>
        Promise.resolve([
          {
            room: aRoom({ id: `!r:${userId}` }),
            unread: { unreadCount, mentionCount: unreadCount > 0 ? 1 : 0 }
          }
        ])
    }
  }
})
const accounts = [
  accountOf('@owner:hs.test', 0),
  accountOf('@second:hs.test', 2),
  accountOf('@bot.owner.hermes:hs.test', 7, true)
]
jest.mock('@/app/session', () => ({
  useSession: () => ({
    state: {
      status: 'ready',
      accounts,
      activeUserId: '@owner:hs.test'
    }
  })
}))

const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
  <QueryClientProvider client={new QueryClient()}>
    {children}
  </QueryClientProvider>
)

describe('the unread of the accounts of the browser', () => {
  it('counts nothing for a supervised bot account', async () => {
    const { result } = renderHook(() => useAccountsUnread(), { wrapper })

    await waitFor(() => {
      expect(result.current.get('@second:hs.test')?.unreadCount).toBe(2)
    })
    const bot = result.current.get('@bot.owner.hermes:hs.test')
    expect([
      bot?.unreadCount ?? 0,
      bot?.mentionCount ?? 0,
      bot?.hasUnread ?? false
    ]).toEqual([0, 0, false])
  })

  it('adds only the people accounts to what the owner sees (badge, title, switcher)', async () => {
    const { result } = renderHook(() => useAccountsUnread(), { wrapper })
    await waitFor(() => {
      expect(result.current.get('@second:hs.test')?.unreadCount).toBe(2)
    })

    expect(
      addOtherAccounts(
        { unreadCount: 0, mentionCount: 0 },
        result.current,
        '@owner:hs.test'
      )
    ).toEqual({ unreadCount: 2, mentionCount: 1 })
  })
})
