import {
  ClientEvent,
  createClient,
  Direction,
  EventType,
  type MatrixClient,
  MatrixEvent,
  Room,
  RoomEvent,
  RoomMemberEvent,
  SlidingSyncEvent
} from 'matrix-js-sdk'
import {
  SlidingSync,
  SlidingSyncState,
  type MSC3575RoomData,
  type MSC3575SlidingSyncResponse
} from 'matrix-js-sdk/lib/sliding-sync'

import { computeRoomUnread, isUnread } from '@/domain/readState'
import { aRoom } from '@/test/builders'

import { MatrixChatRepository } from './MatrixChatRepository'

const SPACE_ID = '!space:twake.app'
const ROOM_ID = '!room:twake.app'

interface Setup {
  client: MatrixClient
  addRoom: (firstEventType: EventType, token: string | null) => Promise<void>
  addThreadReply: (roomId: string) => void
  repository: MatrixChatRepository
  receive: (roomId: string, data: Partial<MSC3575RoomData>) => void
  slidingSync: SlidingSync
}

/** The real client and the real sliding sync object: only the network is absent. */
const setup = (): Setup => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: '@alice:twake.app'
  })
  const slidingSync = new SlidingSync(
    'https://matrix.twake.app',
    new Map(),
    {},
    client,
    30_000
  )
  // What startClient({ threadSupport: true }) sets, without a network
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const makeEvent = (eventId: string, sender: string): MatrixEvent =>
    new MatrixEvent({
      event_id: eventId,
      sender,
      type: EventType.RoomMessage,
      origin_server_ts: 1,
      content: {
        msgtype: 'm.text',
        body: 'hello',
        ...(eventId !== '$root' && {
          'm.relates_to': { rel_type: 'm.thread', event_id: '$root' }
        })
      }
    })
  return {
    client,
    addRoom: async (firstEventType, token) => {
      const room = new Room(ROOM_ID, client, '@alice:twake.app')
      const timeline = room.getLiveTimeline()
      timeline.initialiseState([])
      timeline.setPaginationToken(token, Direction.Backward)
      await room.addLiveEvents(
        [
          new MatrixEvent({
            event_id: '$first',
            room_id: ROOM_ID,
            sender: '@alice:twake.app',
            type: firstEventType,
            ...(firstEventType === EventType.RoomCreate && { state_key: '' }),
            origin_server_ts: 1,
            content: {}
          })
        ],
        { addToState: false }
      )
      client.store.storeRoom(room)
    },
    addThreadReply: roomId => {
      const room = new Room(roomId, client, '@alice:twake.app')
      const thread = room.createThread(
        '$root',
        makeEvent('$root', '@alice:twake.app'),
        [],
        false
      )
      thread.addEvents([makeEvent('$reply', '@bob:twake.app')], false)
      client.store.storeRoom(room)
    },
    repository: new MatrixChatRepository(client, slidingSync),
    slidingSync,
    receive: (roomId, data) =>
      slidingSync.emit(
        SlidingSyncEvent.RoomData,
        roomId,
        data as MSC3575RoomData
      )
  }
}

const stateEvent = (
  type: string,
  content: Record<string, unknown>,
  stateKey = ''
): MSC3575RoomData['required_state'][number] => ({
  type,
  content,
  state_key: stateKey,
  event_id: `$${type}${stateKey}`,
  sender: '@alice:twake.app',
  origin_server_ts: 0
})

/** The push rules of the account, as the sync sends them. */
const pushRules = (global: Record<string, unknown>): MatrixEvent =>
  new MatrixEvent({ type: EventType.PushRules, content: { global } })

const RESPONSE: MSC3575SlidingSyncResponse = {
  pos: '1',
  lists: {},
  rooms: {},
  extensions: {}
}

describe('MatrixChatRepository', () => {
  it.each([
    [
      'one already over, as the first sync loads it',
      '@bob:twake.app',
      -200_000
    ],
    ['one of the user', '@me:twake.app', 1_000]
  ])(
    'sets no timer for a ring that can make no missed call: %s',
    async (_, sender, sentAt) => {
      jest.useFakeTimers({ now: 1_000 })
      try {
        const { client, repository } = setup()
        jest.spyOn(client, 'getUserId').mockReturnValue('@me:twake.app')
        const told = jest.fn()
        repository.subscribe(told)
        client.emit(
          RoomEvent.Timeline,
          new MatrixEvent({
            event_id: '$ring',
            sender,
            type: EventType.RTCNotification,
            origin_server_ts: sentAt,
            content: {
              notification_type: 'ring',
              sender_ts: sentAt,
              lifetime: 90_000
            }
          }),
          undefined,
          undefined,
          false,
          { timeline: undefined as never, liveEvent: true }
        )
        await jest.advanceTimersByTimeAsync(0)
        told.mockClear()

        await jest.advanceTimersByTimeAsync(100_000)

        expect(told).not.toHaveBeenCalled()
      } finally {
        jest.useRealTimers()
      }
    }
  )

  it('tells the screens when a ring ends: no event says it is missed (D577)', async () => {
    jest.useFakeTimers({ now: 1_000 })
    try {
      const { client, repository } = setup()
      const told = jest.fn()
      repository.subscribe(told)
      client.emit(
        RoomEvent.Timeline,
        new MatrixEvent({
          event_id: '$ring',
          sender: '@bob:twake.app',
          type: EventType.RTCNotification,
          origin_server_ts: 1_000,
          content: {
            notification_type: 'ring',
            sender_ts: 1_000,
            lifetime: 90_000
          }
        }),
        undefined,
        undefined,
        false,
        { timeline: undefined as never, liveEvent: true }
      )
      await jest.advanceTimersByTimeAsync(0)
      told.mockClear()

      await jest.advanceTimersByTimeAsync(89_000)
      expect(told).not.toHaveBeenCalled()

      await jest.advanceTimersByTimeAsync(3_000)
      expect(told).toHaveBeenCalled()
    } finally {
      jest.useRealTimers()
    }
  })

  it('is ready, and tells the screens, only once the whole response is read (D518)', async () => {
    const { repository, slidingSync } = setup()
    const register = jest.spyOn(slidingSync, 'registerExtension')
    repository.watchResponses()
    const extension = register.mock.calls[0]?.[0]
    const told = jest.fn()
    repository.subscribe(told)

    // The SDK says Complete before it reads the receipts: not ready yet
    slidingSync.emit(
      SlidingSyncEvent.Lifecycle,
      SlidingSyncState.RequestFinished,
      RESPONSE
    )
    slidingSync.emit(
      SlidingSyncEvent.Lifecycle,
      SlidingSyncState.Complete,
      RESPONSE
    )
    await Promise.resolve()
    expect(await repository.fetchSyncState()).toBe('initial')
    expect(told).not.toHaveBeenCalled()

    // The last extension of the response has run
    await extension?.onResponseComplete?.()
    await Promise.resolve()
    expect(await repository.fetchSyncState()).toBe('ready')
    expect(told).toHaveBeenCalledTimes(1)
  })

  it('asks for the threads of a room with a gap once the whole response is read, not before (D750)', async () => {
    const { client, repository, receive, slidingSync } = setup()
    const room = new Room(ROOM_ID, client, '@alice:twake.app')
    await room.addLiveEvents(
      [
        new MatrixEvent({
          event_id: '$unread',
          room_id: ROOM_ID,
          sender: '@bob:twake.app',
          type: EventType.RoomMessage,
          origin_server_ts: 1,
          content: { msgtype: 'm.text', body: 'hello' }
        })
      ],
      { addToState: false }
    )
    client.store.storeRoom(room)
    const threadList = jest
      .spyOn(client, 'createThreadListMessagesRequest')
      .mockResolvedValue({ chunk: [] })
    const register = jest.spyOn(slidingSync, 'registerExtension')
    repository.watchResponses()
    const extension = register.mock.calls[0]?.[0]

    receive(ROOM_ID, { limited: true, required_state: [], timeline: [] })
    slidingSync.emit(
      SlidingSyncEvent.Lifecycle,
      SlidingSyncState.Complete,
      RESPONSE
    )
    await new Promise(resolve => setTimeout(resolve, 0))
    // The receipts of the response are not read yet
    expect(threadList).not.toHaveBeenCalled()

    await extension?.onResponseComplete?.()

    expect(threadList.mock.calls.map(([roomId]) => roomId)).toEqual([ROOM_ID])
  })

  it('lists the rooms of a space from the sliding sync responses', async () => {
    const { repository, receive } = setup()

    receive(SPACE_ID, {
      name: 'Twake',
      required_state: [
        stateEvent('m.room.create', { type: 'm.space' }),
        stateEvent('m.space.child', { via: ['twake.app'] }, ROOM_ID)
      ],
      timeline: []
    })
    receive(ROOM_ID, {
      name: 'General',
      required_state: [stateEvent('m.room.create', {})],
      timeline: [],
      notification_count: 2
    })

    const rooms = await repository.roomList.fetchSpaceRooms(SPACE_ID)
    const readState = await repository.roomList.fetchRoomReadState(ROOM_ID)

    expect(rooms).toEqual([
      aRoom({ id: ROOM_ID, createdAt: 0, parentSpaceIds: [SPACE_ID] })
    ])
    expect(readState?.main.unreadCount).toBe(2)
  })

  it('makes the room unread when a thread the user follows gets a reply', async () => {
    const { repository, receive, addThreadReply } = setup()
    receive(ROOM_ID, {
      name: 'General',
      required_state: [stateEvent('m.room.create', {})],
      timeline: [],
      notification_count: 0
    })
    addThreadReply(ROOM_ID)

    const readState = await repository.roomList.fetchRoomReadState(ROOM_ID)

    expect(readState?.main.unreadCount).toBe(0)
    expect(readState && isUnread(computeRoomUnread(readState))).toBe(true)
  })

  it('dates a room by its last message, never by a later state event', async () => {
    const { repository, receive, client } = setup()
    const room = new Room(ROOM_ID, client, '@alice:twake.app')
    room.updateMyMembership('join')
    room.getLiveTimeline().initialiseState([])
    await room.addLiveEvents(
      [
        new MatrixEvent({
          event_id: '$message',
          room_id: ROOM_ID,
          sender: '@bob:twake.app',
          type: EventType.RoomMessage,
          origin_server_ts: 10,
          content: { msgtype: 'm.text', body: 'hello' }
        }),
        // What a bridge rewrites in bursts
        new MatrixEvent({
          event_id: '$levels',
          room_id: ROOM_ID,
          sender: '@bridge:twake.app',
          type: EventType.RoomPowerLevels,
          state_key: '',
          origin_server_ts: 20,
          content: {}
        })
      ],
      { addToState: false }
    )
    client.store.storeRoom(room)
    receive(ROOM_ID, {
      name: 'General',
      required_state: [stateEvent('m.room.create', {})],
      timeline: []
    })
    // A room without a message: the day it was created
    receive(SPACE_ID, {
      name: 'Twake',
      required_state: [
        {
          ...stateEvent('m.room.create', { type: 'm.space' }),
          origin_server_ts: 5
        }
      ],
      timeline: []
    })

    const items = await repository.roomList.fetchRoomList()

    expect(items.map(item => [item.room.id, item.lastActivityAt])).toEqual([
      [ROOM_ID, 10],
      [SPACE_ID, 5]
    ])
  })

  it('asks the server for a last message the sync window no longer holds', async () => {
    const { repository, receive, client } = setup()
    const room = new Room(ROOM_ID, client, '@alice:twake.app')
    room.updateMyMembership('join')
    const timeline = room.getLiveTimeline()
    timeline.initialiseState([])
    timeline.setPaginationToken('p1', Direction.Backward)
    await room.addLiveEvents(
      [
        new MatrixEvent({
          event_id: '$levels',
          room_id: ROOM_ID,
          sender: '@bridge:twake.app',
          type: EventType.RoomPowerLevels,
          state_key: '',
          origin_server_ts: 20,
          content: {}
        })
      ],
      { addToState: false }
    )
    client.store.storeRoom(room)
    const ask = jest.spyOn(client, 'createMessagesRequest').mockResolvedValue({
      start: 's',
      chunk: [
        {
          event_id: '$message',
          room_id: ROOM_ID,
          sender: '@bob:twake.app',
          type: EventType.RoomMessage,
          origin_server_ts: 10,
          content: { msgtype: 'm.text', body: 'hello' }
        }
      ]
    })
    receive(ROOM_ID, {
      name: 'General',
      required_state: [stateEvent('m.room.create', {})],
      timeline: []
    })
    // The notice of the sync goes first
    await Promise.resolve()
    const refreshed = new Promise<void>(resolve => {
      repository.subscribe(() => {
        resolve()
      })
    })

    const before = await repository.roomList.fetchRoomList()
    await refreshed
    const after = await repository.roomList.fetchRoomList()
    await repository.roomList.fetchRoomList()

    expect(before[0]?.lastActivityAt).toBe(0)
    expect(after[0]?.lastActivityAt).toBe(10)
    expect(after[0]?.lastMessage?.text).toBe('hello')
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('tells the screens a room was named again, its members once loaded', async () => {
    const { client, repository } = setup()
    const room = new Room(ROOM_ID, client, '@alice:twake.app')
    const refreshed = new Promise<unknown>(resolve => {
      repository.subscribe(resolve)
    })

    client.emit(RoomEvent.Name, room)

    await expect(refreshed).resolves.toEqual([
      { kind: 'state', roomId: ROOM_ID }
    ])
  })

  it('tells which room and what changed, a burst in one call', async () => {
    const { client, repository } = setup()
    const told = jest.fn()
    repository.subscribe(told)

    client.emit(
      RoomMemberEvent.Typing,
      {} as never,
      {
        roomId: '!other:twake.app'
      } as never
    )
    client.emit(
      RoomMemberEvent.Typing,
      {} as never,
      {
        roomId: '!other:twake.app'
      } as never
    )
    client.emit(
      ClientEvent.AccountData,
      new MatrixEvent({ type: EventType.Direct, content: {} })
    )
    await Promise.resolve()

    expect(told).toHaveBeenCalledTimes(1)
    expect(told).toHaveBeenCalledWith([
      { kind: 'typing', roomId: '!other:twake.app' },
      { kind: 'account', roomId: undefined }
    ])
  })

  // A level changed on another device: the open room reads it from its view,
  // which an `account` change of no room does not refresh
  it('tells new push rules as a change that refreshes every view', async () => {
    const { client, repository } = setup()
    const told = jest.fn()
    repository.subscribe(told)

    client.emit(
      ClientEvent.AccountData,
      pushRules({ override: [{ rule_id: ROOM_ID }] }),
      pushRules({})
    )
    await Promise.resolve()

    expect(told).toHaveBeenCalledTimes(1)
    expect(told).toHaveBeenCalledWith([{ kind: 'all' }])
  })

  // Every page load: the first sync sends the rules, with none held before.
  // Nothing changed for the user, so no view is read again
  it('tells the push rules of the first sync as account data, without refreshing every view', async () => {
    const { client, repository } = setup()
    const told = jest.fn()
    repository.subscribe(told)

    client.emit(ClientEvent.AccountData, pushRules({}))
    await Promise.resolve()

    expect(told).toHaveBeenCalledTimes(1)
    expect(told).toHaveBeenCalledWith([{ kind: 'account' }])
  })

  it('tells push rules sent again unchanged as account data, without refreshing every view', async () => {
    const { client, repository } = setup()
    const told = jest.fn()
    repository.subscribe(told)

    client.emit(
      ClientEvent.AccountData,
      pushRules({ override: [{ rule_id: ROOM_ID }] }),
      pushRules({ override: [{ rule_id: ROOM_ID }] })
    )
    await Promise.resolve()

    expect(told).toHaveBeenCalledTimes(1)
    expect(told).toHaveBeenCalledWith([{ kind: 'account' }])
  })

  it('keeps what changed during a response and tells it once the response is read (D518)', async () => {
    const { client, repository, slidingSync } = setup()
    const register = jest.spyOn(slidingSync, 'registerExtension')
    repository.watchResponses()
    const extension = register.mock.calls[0]?.[0]
    const told = jest.fn()
    repository.subscribe(told)

    slidingSync.emit(
      SlidingSyncEvent.Lifecycle,
      SlidingSyncState.RequestFinished,
      RESPONSE
    )
    client.emit(
      RoomMemberEvent.Typing,
      {} as never,
      {
        roomId: '!other:twake.app'
      } as never
    )
    await Promise.resolve()
    expect(told).not.toHaveBeenCalled()

    await extension?.onResponseComplete?.()
    await Promise.resolve()

    expect(told).toHaveBeenCalledWith([
      { kind: 'typing', roomId: '!other:twake.app' },
      { kind: 'sync', roomId: undefined }
    ])
  })

  it('knows nothing of a room the sync did not send', async () => {
    const { repository } = setup()

    expect(await repository.roomList.fetchRoomReadState(ROOM_ID)).toBeNull()
    expect(await repository.roomList.fetchSpaceRooms(SPACE_ID)).toEqual([])
  })

  it('cannot send a receipt for an event the client does not have', async () => {
    const { repository } = setup()

    const result = await repository.saveReadReceipts(ROOM_ID, [
      { threadId: 'main', eventId: '$unknown' }
    ])

    expect(result).toEqual({ ok: false, error: 'event_not_found' })
  })

  it('moves the read marker of the room with the receipt of its timeline', async () => {
    const { client, repository, addRoom } = setup()
    await addRoom(EventType.RoomMessage, null)
    const receipt = jest.spyOn(client, 'sendReadReceipt').mockResolvedValue({})
    const marker = jest
      .spyOn(client, 'setRoomReadMarkersHttpRequest')
      .mockResolvedValue({})

    await repository.saveReadReceipts(ROOM_ID, [
      { threadId: 'main', eventId: '$first' }
    ])

    expect(receipt).toHaveBeenCalledTimes(1)
    expect(marker).toHaveBeenCalledWith(ROOM_ID, '$first')
  })

  describe('fetchHasOlderMessages', () => {
    const withTimeline = async (
      type: EventType,
      token: string | null
    ): Promise<MatrixChatRepository> => {
      const { repository, addRoom } = setup()
      await addRoom(type, token)
      return repository
    }

    it('has none when the timeline starts at the creation of the room', async () => {
      const repository = await withTimeline(EventType.RoomCreate, 'p1')

      expect(await repository.timelines.fetchHasOlderMessages(ROOM_ID)).toBe(
        false
      )
    })

    it('has some when the timeline stops before the creation and a token is left, without asking the server (D532)', async () => {
      const { repository, addRoom, client } = setup()
      await addRoom(EventType.RoomMessage, 'p1')
      const ask = jest.spyOn(client, 'createMessagesRequest')

      expect(await repository.timelines.fetchHasOlderMessages(ROOM_ID)).toBe(
        true
      )
      expect(ask).not.toHaveBeenCalled()
    })

    it('has none without a token', async () => {
      const repository = await withTimeline(EventType.RoomMessage, null)

      expect(await repository.timelines.fetchHasOlderMessages(ROOM_ID)).toBe(
        false
      )
    })
  })

  describe('fetchLinkPreview', () => {
    const URL_ASKED = 'https://example.org/secret'
    const preview = async (
      encrypted: boolean | 'unknown'
    ): Promise<{ asked: jest.SpyInstance; result: unknown }> => {
      const { client, repository, addRoom } = setup()
      await addRoom(EventType.RoomCreate, null)
      const room = client.getRoom(ROOM_ID)
      if (room && encrypted !== 'unknown') {
        jest.spyOn(room, 'hasEncryptionStateEvent').mockReturnValue(encrypted)
      }
      const asked = jest.spyOn(client, 'getUrlPreview').mockResolvedValue({
        'og:type': 'website',
        'og:url': URL_ASKED,
        'og:title': 'Page'
      })
      const roomId = encrypted === 'unknown' ? '!other:twake.app' : ROOM_ID
      return {
        asked,
        result: await repository.fetchLinkPreview(roomId, URL_ASKED)
      }
    }

    it('asks the homeserver in a room in the clear', async () => {
      const { asked, result } = await preview(false)

      expect(asked).toHaveBeenCalledTimes(1)
      expect(result).toMatchObject({ title: 'Page' })
    })

    it('never asks the homeserver in an encrypted room', async () => {
      const { asked, result } = await preview(true)

      expect(asked).not.toHaveBeenCalled()
      expect(result).toBeNull()
    })

    it('never asks the homeserver in an unknown room', async () => {
      const { asked, result } = await preview('unknown')

      expect(asked).not.toHaveBeenCalled()
      expect(result).toBeNull()
    })
  })
})

// Changing the subscriptions makes the SDK send its request again, and abort
// the one in flight (`SlidingSync.resend`): the first sync of a room link
describe('MatrixChatRepository, opening the room already open', () => {
  it('sends no new sync request when told to open the room it already has open', async () => {
    const { repository, slidingSync } = setup()
    // What the start does with the room of the URL (D559)
    await repository.saveOpenRoom(ROOM_ID)
    const resend = jest.spyOn(slidingSync, 'resend')

    // What the screen of that room does once mounted
    await repository.saveOpenRoom(ROOM_ID)

    expect(resend).not.toHaveBeenCalled()
  })

  it('still asks for another room, and for the first one when the user comes back to it', async () => {
    const { repository, slidingSync } = setup()
    const subscribe = jest.spyOn(slidingSync, 'modifyRoomSubscriptions')
    await repository.saveOpenRoom(ROOM_ID)

    await repository.saveOpenRoom(SPACE_ID)
    expect(subscribe).toHaveBeenLastCalledWith(new Set([SPACE_ID]))
    await repository.saveOpenRoom(ROOM_ID)

    expect(subscribe).toHaveBeenLastCalledWith(new Set([ROOM_ID]))
    expect(subscribe).toHaveBeenCalledTimes(3)
  })
})
