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
// Lifting the mutes that ended has its own spec; its listener would replace
// the one of LiveUpdates in the fake `subscribe` (D920)
jest.mock('./useLiftExpiredMutes', () => ({
  useLiftExpiredMutes: () => undefined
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

// Under a slow server every wait counts: the first answer of the sync goes
// to the screen at once; the bursts that follow are still merged
describe('LiveUpdates, the first answer of the sync', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  // A change told without its kind while the response was read (a room
  // named, a setting) turns the whole burst into « all »
  const FIRST: [string, readonly Change[]][] = [
    ['told as a sync', [{ kind: 'sync' }]],
    ['told as a change of everything', [{ kind: 'all' }]]
  ]

  it.each(FIRST)(
    'reads the room list at once when the first sync is read, %s',
    async (_, changes) => {
      const fetched = setup()
      await flush(0)
      const before = fetched.get('rooms') ?? 0

      mockEmit(changes)
      await flush(0)

      expect(fetched.get('rooms')).toBe(before + 1)
    }
  )

  it.each(FIRST)(
    'reads the room list at once when the first sync is read, %s, even while a typing waits',
    async (_, changes) => {
      const fetched = setup()
      await flush(0)
      const before = fetched.get('rooms') ?? 0

      mockEmit([{ kind: 'typing', roomId: '!B' }])
      await flush(50)
      mockEmit(changes)
      await flush(0)

      expect(fetched.get('rooms')).toBe(before + 1)
    }
  )

  it('reads the list once more, not twice, for the changes that come with the first sync', async () => {
    const fetched = setup()
    await flush(0)
    const before = fetched.get('rooms') ?? 0

    mockEmit([{ kind: 'sync' }, { kind: 'timeline', roomId: '!A' }])
    await flush(0)
    expect(fetched.get('rooms')).toBe(before + 1)
    await flush(1_000)

    expect(fetched.get('rooms')).toBe(before + 1)
  })

  it('still merges the later syncs: nothing is read before 150 ms, then once', async () => {
    const fetched = setup()
    await flush(0)
    mockEmit([{ kind: 'sync' }])
    await flush(1_000)
    const before = fetched.get('rooms') ?? 0

    mockEmit([{ kind: 'sync' }])
    await flush(50)
    mockEmit([{ kind: 'sync' }])
    await flush(90)
    expect(fetched.get('rooms')).toBe(before)
    await flush(20)

    expect(fetched.get('rooms')).toBe(before + 1)
  })

  it('shows the list as the first sync left it when that sync is read while the list is still being read', async () => {
    const client = new QueryClient()
    // What the client holds: each read answers what it held when it began
    let held = 'before the first sync'
    const answers: (() => void)[] = []
    const rooms = new QueryObserver(client, {
      queryKey: chatKeys.rooms('a'),
      queryFn: () => {
        const list = held
        return new Promise<string>(resolve => {
          answers.push(() => {
            resolve(list)
          })
        })
      }
    })
    rooms.subscribe(() => undefined)
    render(
      createElement(QueryClientProvider, { client }, createElement(LiveUpdates))
    )
    await flush(0)
    expect(answers).toHaveLength(1)

    held = 'after the first sync'
    mockEmit([{ kind: 'sync' }])
    await flush(0)
    // The slow first read answers last, with the list of before the sync
    for (const answer of answers.toReversed()) answer()
    await flush(1_000)

    expect(rooms.getCurrentResult().data).toBe('after the first sync')
    // The read under way, then one for the sync: no third
    expect(answers).toHaveLength(2)
  })

  it('gives a burst that follows the first sync its whole 150 ms, whatever waited before', async () => {
    const fetched = setup()
    await flush(0)
    // A message starts the 150 ms; the first sync, 100 ms later, reads at once
    mockEmit([{ kind: 'timeline', roomId: '!B' }])
    await flush(100)
    mockEmit([{ kind: 'sync' }])
    await flush(0)
    const before = fetched.get('viewA') ?? 0

    // 20 ms later a new burst begins: 30 ms before the first delay would end
    await flush(20)
    mockEmit([{ kind: 'timeline', roomId: '!A' }])
    await flush(140)
    expect(fetched.get('viewA')).toBe(before)
    await flush(20)

    expect(fetched.get('viewA')).toBe(before + 1)
  })
})

/**
 * Issue 739, slice C1: how many queries each kind of change reads again.
 * Three rooms and two accounts are on screen; LiveUpdates serves the
 * account `a`. The budget of a change is what it moved, nothing else: a
 * message in a room moves that room and the list, never another room, a
 * setting or the other account.
 */
describe('LiveUpdates refetch budget (issue 739)', () => {
  const ROOMS = ['!A', '!B', '!C'] as const
  const roomQueries = (room: string): string[] =>
    ['view', 'unread', 'members', 'pins', 'typing'].map(
      name => `${name}${room}`
    )
  const LIST = ['rooms', 'activity', 'badges']
  const ACCOUNT_LEVEL = ['archive', 'folders', 'notifications', 'profile']

  function setupBudget(): { delta: () => string[] } {
    const client = new QueryClient()
    const fetched = new Map<string, number>()
    const watch = (name: string, queryKey: readonly unknown[]): void => {
      fetched.set(name, 0)
      new QueryObserver(client, {
        queryKey,
        queryFn: () => {
          fetched.set(name, (fetched.get(name) ?? 0) + 1)
          return Promise.resolve(fetched.get(name))
        }
      }).subscribe(() => undefined)
    }
    for (const room of ROOMS) {
      watch(`view${room}`, chatKeys.chatView('a', room))
      watch(`unread${room}`, chatKeys.timelineUnread('a', room))
      watch(`members${room}`, chatKeys.members('a', room))
      watch(`pins${room}`, chatKeys.pins('a', room))
      watch(`typing${room}`, chatKeys.typing('a', room))
    }
    watch('rooms', chatKeys.rooms('a'))
    watch('activity', chatKeys.activity('a'))
    watch('badges', chatKeys.spaceBadges('a'))
    watch('unreadThreads', chatKeys.unreadThreads('a'))
    watch('archive', chatKeys.archive('a'))
    watch('folders', chatKeys.folders('a'))
    watch('notifications', chatKeys.notificationSettings('a'))
    watch('profile', chatKeys.ownProfile('a'))
    // The second account on screen: LiveUpdates of `a` never moves it
    watch('rooms@b', chatKeys.rooms('b'))
    watch('view!A@b', chatKeys.chatView('b', '!A'))
    render(
      createElement(QueryClientProvider, { client }, createElement(LiveUpdates))
    )
    let seen = new Map<string, number>()
    return {
      // The queries read again since the last call, sorted
      delta: () => {
        const changed = [...fetched]
          .filter(([name, count]) => count !== (seen.get(name) ?? 0))
          .map(([name]) => name)
          .sort()
        seen = new Map(fetched)
        return changed
      }
    }
  }

  const sorted = (...names: string[]): string[] => [...names].sort()
  // What a change in the room moves: its queries, the list, the threads
  const roomAndList = (room: string): string[] =>
    sorted(...roomQueries(room), ...LIST, 'unreadThreads')

  async function emitAndRead(
    changes: readonly Change[] | undefined
  ): Promise<string[]> {
    const { delta } = setupBudget()
    await flush(0)
    delta()
    mockEmit(changes)
    await flush(200)
    return delta()
  }

  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it.each(['timeline', 'decrypted', 'receipt'] as const)(
    'a %s change in a room reads that room and the list, not the others',
    async kind => {
      expect(await emitAndRead([{ kind, roomId: '!A' }])).toEqual(
        roomAndList('!A')
      )
    }
  )

  it('a typing reads the typing of its room only, the list a second later', async () => {
    const { delta } = setupBudget()
    await flush(0)
    delta()
    mockEmit([{ kind: 'typing', roomId: '!B' }])
    await flush(200)
    expect(delta()).toEqual(['typing!B'])
    await flush(1_000)
    expect(delta()).toEqual(sorted(...LIST))
  })

  it('the end of a sync response reads the list alone', async () => {
    expect(await emitAndRead([{ kind: 'sync' }])).toEqual(sorted(...LIST))
  })

  it('a change of the state of a room reads that room and the list, not the account settings', async () => {
    expect(await emitAndRead([{ kind: 'state', roomId: '!A' }])).toEqual(
      roomAndList('!A')
    )
  })

  it('a change of the account data reads no room', async () => {
    const read = await emitAndRead([{ kind: 'account' }])
    expect(
      read.filter(name => ROOMS.some(room => name.endsWith(room)))
    ).toEqual([])
    // The settings of the account and the list do move
    expect(read).toEqual(
      expect.arrayContaining([...LIST, ...ACCOUNT_LEVEL].sort())
    )
  })

  it('a burst of messages in two rooms reads each of them once', async () => {
    const { delta } = setupBudget()
    await flush(0)
    delta()
    for (let i = 0; i < 5; i += 1) {
      mockEmit([{ kind: 'timeline', roomId: '!A' }])
      mockEmit([{ kind: 'timeline', roomId: '!B' }])
      await flush(20)
    }
    await flush(200)
    expect(delta()).toEqual(
      sorted(
        ...roomQueries('!A'),
        ...roomQueries('!B'),
        ...LIST,
        'unreadThreads'
      )
    )
  })

  it('a change it does not know reads the whole account, and never another one', async () => {
    const read = await emitAndRead(undefined)
    // 5 queries of each of 3 rooms, the list (3), the threads, the settings (4)
    expect(read).toHaveLength(15 + LIST.length + 1 + ACCOUNT_LEVEL.length)
    expect(read.filter(name => name.endsWith('@b'))).toEqual([])
  })
})
