/** @jest-environment jsdom */
// #1363: the people search of the Create flow, the Contacts screen, the add
// members and the quick switcher asks the directory of ToM once the typing
// rests (about 250 ms): « marketing » typed key by key is one POST
// lookup/match, not one per key.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import { type ReactNode } from 'react'

import { type Contact } from '@/domain/contact'

import { chatKeys } from './queries'
import { useContactChoices } from './useContactChoices'

const mockApp = {
  rooms: { fetchRoomList: () => Promise.resolve([]) },
  contacts: {
    fetchAddressBook: () => Promise.resolve([]),
    searchContacts: jest.fn(
      (
        _text: string,
        _input: string,
        _signal?: AbortSignal
      ): Promise<Contact[]> => Promise.resolve([])
    )
  }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account', userId: '@me:x' })
}))

const martin: Contact = {
  userId: '@martin:x',
  displayName: 'Martin Marketing',
  firstName: null,
  lastName: null,
  emails: [],
  phones: [],
  avatarUrl: null
}

const BETWEEN_KEYS_MS = 100

const advance = (ms: number): Promise<void> =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms)
  })

interface Typing {
  typeKeyByKey: (text: string) => Promise<void>
  /** One more key: the field now holds `text`. */
  typeKey: (text: string) => Promise<void>
  offered: () => string[]
}

function renderSearch(): Typing {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } }
  })
  client.setQueryData(chatKeys.rooms('account'), [])
  client.setQueryData(chatKeys.addressBook('account'), [])
  const { result, rerender } = renderHook(
    ({ query }: { query: string }) => useContactChoices(query),
    {
      initialProps: { query: '' },
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      )
    }
  )
  return {
    typeKeyByKey: async text => {
      for (let end = 1; end <= text.length; end += 1) {
        rerender({ query: text.slice(0, end) })
        await advance(BETWEEN_KEYS_MS)
      }
    },
    typeKey: async text => {
      rerender({ query: text })
      await advance(BETWEEN_KEYS_MS)
    },
    offered: () => result.current.map(({ displayName }) => displayName)
  }
}

const searched = (): unknown[] =>
  mockApp.contacts.searchContacts.mock.calls.map(([text]) => text)

describe('useContactChoices, the directory search waits for the typing to rest (#1363)', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockApp.contacts.searchContacts.mockResolvedValue([martin])
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('typing « marketing » key by key asks the directory once, for « marketing »', async () => {
    const search = renderSearch()

    await search.typeKeyByKey('marketing')
    await advance(1000)

    expect(searched()).toEqual(['marketing'])
  })

  it('asks nothing while the typing goes on', async () => {
    const search = renderSearch()

    await search.typeKeyByKey('marketi')

    expect(searched()).toEqual([])
  })

  it('offers the person found once the typing rested', async () => {
    const search = renderSearch()

    await search.typeKeyByKey('marketing')
    await advance(1000)

    expect(search.offered()).toEqual(['Martin Marketing'])
  })

  it('a search already sent is cancelled when the next key arrives', async () => {
    // ToM is slow: the first search is still on its way at the next key
    mockApp.contacts.searchContacts.mockImplementation(
      () => new Promise<Contact[]>(() => undefined)
    )
    const search = renderSearch()

    await search.typeKeyByKey('market')
    await advance(1000)
    const [first] = mockApp.contacts.searchContacts.mock.calls
    await search.typeKey('marketi')

    expect(first?.[0]).toBe('market')
    const signal = first?.find(arg => arg instanceof AbortSignal)
    expect(signal).toBeInstanceOf(AbortSignal)
    expect(signal instanceof AbortSignal && signal.aborted).toBe(true)
  })
})
