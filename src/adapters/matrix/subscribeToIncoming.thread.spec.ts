import {
  createClient,
  EventType,
  FeatureSupport,
  MatrixEvent,
  RoomEvent,
  Room,
  Thread,
  type MatrixClient
} from 'matrix-js-sdk'

import { type IncomingNotice } from '@/domain/notifications'
import { type ThreadPref } from '@/domain/threadFollow'

import { subscribeToIncoming } from './subscribeToIncoming'

const ME = '@me:twake.app'
const ALICE = '@alice:twake.app'
const BOB = '@bob:twake.app'
const ROOM_ID = '!room:twake.app'
const ROOT = '$root'

const message = (
  eventId: string,
  sender: string,
  threadRootId?: string
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM_ID,
    sender,
    type: EventType.RoomMessage,
    origin_server_ts: Date.now(),
    content: {
      msgtype: 'm.text',
      body: 'hello',
      ...(threadRootId && {
        'm.relates_to': { rel_type: 'm.thread', event_id: threadRootId }
      })
    }
  })

const fetchedRoot = (
  sender: string,
  currentUserParticipated: boolean,
  latestEvent: MatrixEvent
): MatrixEvent['event'] => ({
  ...message(ROOT, sender).event,
  origin_server_ts: Date.now() - 3_600_000,
  unsigned: {
    'm.relations': {
      'm.thread': {
        count: 2,
        current_user_participated: currentUserParticipated,
        latest_event: latestEvent.event
      }
    }
  }
})

const settle = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 50))

const setup = (
  prefs: ReadonlyMap<string, ThreadPref> = new Map()
): {
  client: MatrixClient
  arrive: (...events: MatrixEvent[]) => Promise<void>
  noticesOf: (eventId: string) => IncomingNotice[]
} => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const room = new Room(ROOM_ID, client, ME)
  client.reEmitter.reEmit(room, [RoomEvent.Timeline])
  const notices: IncomingNotice[] = []
  subscribeToIncoming(
    client,
    () => new Set<string>(),
    notice => notices.push(notice),
    (roomId: string) => new Map(roomId === ROOM_ID ? prefs : [])
  )
  return {
    client,
    arrive: async (...events) => {
      for (const event of events) {
        await room.addLiveEvents([event], { addToState: false })
      }
    },
    noticesOf: eventId => notices.filter(notice => notice.messageId === eventId)
  }
}

describe('subscribeToIncoming, a reply in a thread', () => {
  it('tells a reply in a thread once', async () => {
    const { arrive, noticesOf } = setup()

    await arrive(message(ROOT, ALICE), message('$reply', BOB, ROOT))

    expect(noticesOf('$reply')).toHaveLength(1)
    expect(noticesOf(ROOT)).toHaveLength(1)
  })

  it('marks a reply in the thread of someone else, never answered, as not followed', async () => {
    const { arrive, noticesOf } = setup()

    await arrive(message(ROOT, ALICE), message('$reply', BOB, ROOT))

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: false, isMuted: false }
      })
    ])
  })

  it('marks the first reply to a root of the user as followed', async () => {
    const { arrive, noticesOf } = setup()

    await arrive(message(ROOT, ME), message('$reply', BOB, ROOT))

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: true, isMuted: false }
      })
    ])
  })

  it('marks a reply in a thread the user answered earlier as followed', async () => {
    const { arrive, noticesOf } = setup()

    await arrive(
      message(ROOT, ALICE),
      message('$mine', ME, ROOT),
      message('$reply', BOB, ROOT)
    )

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: true, isMuted: false }
      })
    ])
  })

  it('marks a reply as followed when the user chose to follow the thread without taking part', async () => {
    const { arrive, noticesOf } = setup(new Map([[ROOT, 'follow']]))

    await arrive(message(ROOT, ALICE), message('$reply', BOB, ROOT))

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: true, isMuted: false }
      })
    ])
  })

  it('marks a reply as not followed when the user unfollowed the thread they started', async () => {
    const { arrive, noticesOf } = setup(new Map([[ROOT, 'unfollow']]))

    await arrive(message(ROOT, ME), message('$reply', BOB, ROOT))

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: false, isMuted: false }
      })
    ])
  })

  it('marks a reply in a muted thread as muted', async () => {
    const { arrive, noticesOf } = setup(new Map([[ROOT, 'mute']]))

    await arrive(message(ROOT, ME), message('$reply', BOB, ROOT))

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: true, isMuted: true }
      })
    ])
  })

  it('leaves a message of the main timeline without a thread, beside a thread', async () => {
    const { arrive, noticesOf } = setup(new Map([[ROOT, 'unfollow']]))

    await arrive(
      message(ROOT, ALICE),
      message('$reply', BOB, ROOT),
      message('$main', BOB)
    )

    expect(noticesOf(ROOT)).toHaveLength(1)
    expect(noticesOf(ROOT)[0]).not.toHaveProperty('thread')
    expect(noticesOf('$main')).toHaveLength(1)
    expect(noticesOf('$main')[0]).not.toHaveProperty('thread')
  })

  it('tells a reply at once when the server has no threads, even without its root', async () => {
    const { arrive, noticesOf } = setup()

    await arrive(message('$reply', BOB, ROOT))

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: false, isMuted: false }
      })
    ])
  })
})

describe('subscribeToIncoming, a reply in a thread, on a server with threads', () => {
  beforeAll(() => {
    Thread.hasServerSideSupport = FeatureSupport.Stable
  })
  afterAll(() => {
    Thread.hasServerSideSupport = FeatureSupport.None
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('tells a reply in a thread once, marked as a thread reply', async () => {
    const { client, arrive, noticesOf } = setup()
    const root = message(ROOT, ME)
    jest.spyOn(client, 'fetchRoomEvent').mockResolvedValue(root.event)
    jest.spyOn(client, 'paginateEventTimeline').mockResolvedValue(true)

    await arrive(root, message('$reply', BOB, ROOT))

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: true, isMuted: false }
      })
    ])
  })

  it('marks a reply as followed when the root, fetched after a reload, says the user took part', async () => {
    const { client, arrive, noticesOf } = setup()
    const reply = message('$reply', BOB, ROOT)
    jest
      .spyOn(client, 'fetchRoomEvent')
      .mockResolvedValue(fetchedRoot(ALICE, true, reply))
    jest.spyOn(client, 'paginateEventTimeline').mockResolvedValue(true)

    await arrive(reply)
    await settle()

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: true, isMuted: false }
      })
    ])
  })

  it('marks a reply as not followed when the root, fetched after a reload, says the user never took part', async () => {
    const { client, arrive, noticesOf } = setup()
    const reply = message('$reply', BOB, ROOT)
    jest
      .spyOn(client, 'fetchRoomEvent')
      .mockResolvedValue(fetchedRoot(ALICE, false, reply))
    jest.spyOn(client, 'paginateEventTimeline').mockResolvedValue(true)

    await arrive(reply)
    await settle()

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: false, isMuted: false }
      })
    ])
  })

  it('tells a reply at once when the room holds the root of its thread, however slow the server', async () => {
    const { client, arrive, noticesOf } = setup()
    jest
      .spyOn(client, 'fetchRoomEvent')
      .mockReturnValue(new Promise<never>(() => undefined))
    jest.spyOn(client, 'paginateEventTimeline').mockResolvedValue(true)

    await arrive(message(ROOT, ALICE), message('$reply', BOB, ROOT))

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: false, isMuted: false }
      })
    ])
  })

  it('tells a reply of a new thread at 5 s, as not followed, when its root never comes', async () => {
    jest.useFakeTimers()
    const { client, arrive, noticesOf } = setup()
    jest
      .spyOn(client, 'fetchRoomEvent')
      .mockReturnValue(new Promise<never>(() => undefined))
    jest.spyOn(client, 'paginateEventTimeline').mockResolvedValue(true)

    await arrive(message('$reply', BOB, ROOT))
    await jest.advanceTimersByTimeAsync(4_999)

    expect(noticesOf('$reply')).toEqual([])

    await jest.advanceTimersByTimeAsync(1)

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: false, isMuted: false }
      })
    ])
  })

  it('tells a reply of a new thread at 5 s, as not followed, when its root cannot be fetched', async () => {
    jest.useFakeTimers()
    const { client, arrive, noticesOf } = setup()
    jest
      .spyOn(client, 'fetchRoomEvent')
      .mockRejectedValue(new Error('M_NOT_FOUND'))
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
    jest.spyOn(client, 'paginateEventTimeline').mockResolvedValue(true)

    await arrive(message('$reply', BOB, ROOT))
    await jest.advanceTimersByTimeAsync(4_999)

    expect(noticesOf('$reply')).toEqual([])

    await jest.advanceTimersByTimeAsync(1)

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: false, isMuted: false }
      })
    ])
  })

  it('tells a reply once when the root of its thread comes after it', async () => {
    jest.useFakeTimers()
    const { client, arrive, noticesOf } = setup()
    const reply = message('$reply', BOB, ROOT)
    jest
      .spyOn(client, 'fetchRoomEvent')
      .mockResolvedValue(fetchedRoot(ALICE, true, reply))
    jest.spyOn(client, 'paginateEventTimeline').mockResolvedValue(true)

    await arrive(reply)
    await jest.advanceTimersByTimeAsync(10_000)
    await arrive(message('$next', ALICE, ROOT))

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: true, isMuted: false }
      })
    ])
  })
})
