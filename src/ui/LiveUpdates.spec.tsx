/** @jest-environment jsdom */
import {
  QueryClient,
  QueryClientProvider,
  QueryObserver
} from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import { createElement } from 'react'

import { type Change } from '@/application/ports/ChatRepository'

import { LiveUpdates } from './LiveUpdates'
import { chatKeys } from './queries'

let mockEmit: (changes?: readonly Change[]) => void = () => undefined
const mockApp = {
  subscribe: (listener: (changes?: readonly Change[]) => void) => {
    mockEmit = listener
    return () => undefined
  },
  rooms: { acceptInvites: () => Promise.resolve(0) },
  contacts: { fetchContactNames: () => Promise.resolve() },
  calls: { callControls: null },
  profile: {},
  assistant: {}
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'a' })
}))
jest.mock('./useMyBot', () => ({
  myBotKey: () => ['myBot', 'a'],
  useMyBot: () => null,
  useMyAssistantRoomId: () => null
}))

const flush = async (ms: number): Promise<void> => {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms)
  })
}

function setup(): Map<string, number> {
  const client = new QueryClient()
  const fetched = new Map<string, number>()
  const watch = (name: string, queryKey: readonly unknown[]): void => {
    fetched.set(name, 0)
    // An observer makes the query active: it refetches when invalidated
    new QueryObserver(client, {
      queryKey,
      queryFn: () => {
        const count = (fetched.get(name) ?? 0) + 1
        fetched.set(name, count)
        return Promise.resolve(count)
      }
    }).subscribe(() => undefined)
  }
  watch('viewA', chatKeys.chatView('a', '!A'))
  watch('viewB', chatKeys.chatView('a', '!B'))
  watch('rooms', chatKeys.rooms('a'))
  watch('archive', chatKeys.archive('a'))
  render(
    createElement(QueryClientProvider, { client }, createElement(LiveUpdates))
  )
  return fetched
}

describe('LiveUpdates', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('leaves the open room alone when another room is typed in', async () => {
    const fetched = setup()
    await flush(0)
    const before = new Map(fetched)

    mockEmit([{ kind: 'typing', roomId: '!B' }])
    await flush(200)

    expect(fetched.get('viewA')).toBe(before.get('viewA'))
    expect(fetched.get('viewB')).toBe(before.get('viewB'))
    expect(fetched.get('archive')).toBe(before.get('archive'))
    // The list shows who types, slowly
    expect(fetched.get('rooms')).toBe(before.get('rooms'))
    await flush(1_000)
    expect(fetched.get('rooms')).toBe((before.get('rooms') ?? 0) + 1)
  })

  it('reads again the view of the room a message came to, and the list', async () => {
    const fetched = setup()
    await flush(0)
    const before = new Map(fetched)

    mockEmit([{ kind: 'timeline', roomId: '!A' }])
    await flush(200)

    expect(fetched.get('viewA')).toBe((before.get('viewA') ?? 0) + 1)
    expect(fetched.get('viewB')).toBe(before.get('viewB'))
    expect(fetched.get('rooms')).toBe((before.get('rooms') ?? 0) + 1)
    expect(fetched.get('archive')).toBe(before.get('archive'))
  })

  it('reads everything again for a change it does not know', async () => {
    const fetched = setup()
    await flush(0)
    const before = new Map(fetched)

    mockEmit()
    await flush(200)

    for (const name of ['viewA', 'viewB', 'rooms', 'archive']) {
      expect(fetched.get(name)).toBe((before.get(name) ?? 0) + 1)
    }
  })
})
