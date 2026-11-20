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
    // Live news: older than the start, a message is history
    origin_server_ts: Date.now(),
    content: {
      msgtype: 'm.text',
      body: 'hello',
      ...(threadRootId && {
        'm.relates_to': { rel_type: 'm.thread', event_id: threadRootId }
      })
    }
  })

/**
 * The root of a thread as the server sends it with /event (MSC3440): an old
 * message, with the summary of its thread bundled in `unsigned`.
 */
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

/** Lets the SDK fetch the root and the client decide, a bounded time. */
const settle = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 50))

/**
 * A room of a client with threads, as sliding sync builds it, and the
 * notices that reach the listener.
 */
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
  // What startClient({ threadSupport: true }) sets, without a network
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const room = new Room(ROOM_ID, client, ME)
  // What SlidingSyncSdk.createRoom does for every room (sliding-sync-sdk.js):
  // the client re-emits the timeline events of the room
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
    // One sync response at a time, as the server sends them
    arrive: async (...events) => {
      for (const event of events) {
        await room.addLiveEvents([event], { addToState: false })
      }
    },
    noticesOf: eventId => notices.filter(notice => notice.messageId === eventId)
  }
}

// The badge counts a thread reply only in a thread the user follows (D60):
// the notification and its sound tell the same replies, so the notice says
// whether the thread is followed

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

  // Without threads on the server the SDK never fetches a root: nothing to
  // wait for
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

// Synapse has threads: the SDK takes another branch to add a reply, and
// fetches the root and the first page of a new thread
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

  // After a reload, sliding sync brings the last 20 events of a room: neither
  // the root nor the earlier reply of the user may be there. The SDK makes the
  // thread on the fly and fetches its root after the reply is told; the root
  // bundles whether the user took part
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

  // The root held by the room says who started the thread: a slow /event of
  // the server must not delay the notice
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
    // The SDK logs the failure and goes on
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
