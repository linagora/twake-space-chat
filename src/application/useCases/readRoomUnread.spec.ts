import { type NotificationLevel } from '@/domain/notifications'
import { type RoomReadState, type ThreadReadState } from '@/domain/readState'

import { makeFetchTimelineUnread } from './readRoomUnread'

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

const fetchFrom = (
  state: Partial<RoomReadState> | null,
  notificationLevel: NotificationLevel = 'all'
): ReturnType<typeof makeFetchTimelineUnread> =>
  makeFetchTimelineUnread({
    roomList: {
      fetchRoomReadState: roomId =>
        Promise.resolve(
          state && {
            roomId,
            main: { unreadCount: 0, mentionCount: 0, latestEventId: null },
            threads: [],
            ...state
          }
        ),
      fetchRoomFlags: () =>
        Promise.resolve({ notificationLevel, isMarkedUnread: false, tag: null })
    }
  })

const main = (unreadCount: number, requestCount?: number): object => ({
  main: {
    unreadCount,
    mentionCount: 0,
    latestEventId: null,
    ...(requestCount === undefined ? {} : { requestCount })
  }
})

describe('fetchTimelineUnread', () => {
  it('counts the main timeline alone: a thread opens no room higher up', async () => {
    const fetch = fetchFrom({
      ...main(0),
      threads: [thread('$t', { unreadCount: 30 })]
    })

    expect(await fetch('!r')).toEqual({ main: 0, threadId: '$t' })
  })

  it('leaves out the requests, which no timeline shows (D268)', async () => {
    expect(await fetchFrom(main(3, 1))('!r')).toEqual({
      main: 2,
      threadId: null
    })
  })

  it('names a followed thread with unread replies', async () => {
    const fetch = fetchFrom({
      threads: [
        thread('$read'),
        thread('$other', { unreadCount: 3, isParticipating: false }),
        thread('$unread', { unreadCount: 2 })
      ]
    })

    expect((await fetch('!r'))?.threadId).toBe('$unread')
  })

  it('names a thread not followed that mentions the user: the row counts it', async () => {
    const fetch = fetchFrom({
      threads: [
        thread('$mention', {
          unreadCount: 1,
          mentionCount: 1,
          isParticipating: false
        })
      ]
    })

    expect((await fetch('!r'))?.threadId).toBe('$mention')
  })

  it('names none for a thread the row does not count', async () => {
    const fetch = fetchFrom({
      threads: [thread('$other', { unreadCount: 3, isParticipating: false })]
    })

    expect((await fetch('!r'))?.threadId).toBeNull()
  })

  it('in a « mentions only » room, counts what its grey count shows', async () => {
    const fetch = fetchFrom(
      { ...main(2), threads: [thread('$t', { unreadCount: 1 })] },
      'mentions'
    )

    expect(await fetch('!r')).toEqual({ main: 2, threadId: '$t' })
  })

  it('in a room that says nothing, counts nothing', async () => {
    const fetch = fetchFrom(
      { ...main(2), threads: [thread('$t', { unreadCount: 1 })] },
      'none'
    )

    expect(await fetch('!r')).toEqual({ main: 0, threadId: null })
  })

  it('knows nothing of a room the sync has not described', async () => {
    expect(await fetchFrom(null)('!r')).toBeNull()
  })
})
