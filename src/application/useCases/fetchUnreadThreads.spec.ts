import { type RoomList } from '@/application/ports/RoomList'
import { type NotificationLevel } from '@/domain/notifications'
import { NO_FLAGS, type ThreadReadState } from '@/domain/readState'

import { makeFetchUnreadThreads, type UnreadThread } from './fetchUnreadThreads'

// The need (Clément, 2026-11-16): a reply that arrives in a thread the user
// takes part in must be told wherever the user is, so the app needs the
// unread threads of EVERY room, not only of the one on screen.

const thread = (
  threadId: string,
  overrides: Partial<ThreadReadState> = {}
): ThreadReadState => ({
  threadId,
  unreadCount: 0,
  mentionCount: 0,
  latestEventId: null,
  isParticipating: true,
  ...overrides
})

let portCalls = 0

function fetchWith(
  states: Record<string, readonly ThreadReadState[] | null>,
  levels: Record<string, NotificationLevel> = {}
): () => Promise<readonly UnreadThread[]> {
  portCalls = 0
  // The only door the use case may knock at: the grouped read, so that the
  // cost does not grow with the rooms (one round trip with the shared worker)
  const roomList: Pick<RoomList, 'fetchRoomReadStates'> = {
    fetchRoomReadStates: () => {
      portCalls += 1
      return Promise.resolve(
        Object.entries(states).map(([roomId, threads]) => ({
          roomId,
          state: threads
            ? {
                roomId,
                main: { unreadCount: 0, mentionCount: 0, latestEventId: null },
                threads
              }
            : null,
          flags: { ...NO_FLAGS, notificationLevel: levels[roomId] ?? 'all' }
        }))
      )
    }
  }
  return makeFetchUnreadThreads({ roomList })
}

const byThread = (a: UnreadThread, b: UnreadThread): number =>
  a.threadId.localeCompare(b.threadId)

describe('fetchUnreadThreads', () => {
  it('lists the unread thread of a room the user is not looking at, with its count', async () => {
    const fetch = fetchWith({
      '!one:localhost': [thread('$t1', { unreadCount: 1 })],
      '!two:localhost': []
    })

    expect(await fetch()).toEqual([
      { roomId: '!one:localhost', threadId: '$t1', unreadCount: 1 }
    ])
  })

  it('lists the unread threads of every room', async () => {
    const fetch = fetchWith({
      '!one:localhost': [thread('$t1', { unreadCount: 2 })],
      '!two:localhost': [thread('$t2', { unreadCount: 5 })]
    })

    expect((await fetch()).toSorted(byThread)).toEqual([
      { roomId: '!one:localhost', threadId: '$t1', unreadCount: 2 },
      { roomId: '!two:localhost', threadId: '$t2', unreadCount: 5 }
    ])
  })

  it('leaves out a thread the user takes no part in', async () => {
    const fetch = fetchWith({
      '!one:localhost': [
        thread('$other', { unreadCount: 3, isParticipating: false })
      ]
    })

    expect(await fetch()).toEqual([])
  })

  it('leaves out a thread the user muted (D60)', async () => {
    const fetch = fetchWith({
      '!one:localhost': [thread('$muted', { unreadCount: 3, isMuted: true })]
    })

    expect(await fetch()).toEqual([])
  })

  it('leaves out a thread that is read', async () => {
    const fetch = fetchWith({
      '!one:localhost': [thread('$read', { unreadCount: 0 })]
    })

    expect(await fetch()).toEqual([])
  })

  it('keeps the unread threads of a room that has read ones too', async () => {
    const fetch = fetchWith({
      '!one:localhost': [
        thread('$read'),
        thread('$unread', { unreadCount: 4 }),
        thread('$other', { unreadCount: 1, isParticipating: false })
      ]
    })

    expect(await fetch()).toEqual([
      { roomId: '!one:localhost', threadId: '$unread', unreadCount: 4 }
    ])
  })

  it('skips a room the sync has not described yet, and still lists the others', async () => {
    const fetch = fetchWith({
      '!unknown:localhost': null,
      '!two:localhost': [thread('$t2', { unreadCount: 1 })]
    })

    expect(await fetch()).toEqual([
      { roomId: '!two:localhost', threadId: '$t2', unreadCount: 1 }
    ])
  })

  it.each<NotificationLevel>(['mentions', 'none'])(
    'says nothing of the threads of a room set to %s',
    async level => {
      const fetch = fetchWith(
        {
          '!quiet:localhost': [thread('$t1', { unreadCount: 3 })],
          '!loud:localhost': [thread('$t2', { unreadCount: 1 })]
        },
        { '!quiet:localhost': level }
      )

      expect(await fetch()).toEqual([
        { roomId: '!loud:localhost', threadId: '$t2', unreadCount: 1 }
      ])
    }
  )

  it('lists nothing when the user has no room', async () => {
    expect(await fetchWith({})()).toEqual([])
  })

  // 2N + 1 calls made 1001 round trips for 500 rooms (D690, Risk)
  it.each([1, 10, 100])(
    'asks the port once, whatever the number of rooms (%i)',
    async rooms => {
      const states = Object.fromEntries(
        Array.from({ length: rooms }, (_, i) => [
          `!room${String(i)}:localhost`,
          [thread(`$t${String(i)}`, { unreadCount: 1 })]
        ])
      )
      const fetch = fetchWith(states)

      expect(await fetch()).toHaveLength(rooms)
      expect(portCalls).toBe(1)
    }
  )
})
