import {
  createClient,
  EventType,
  MatrixEvent,
  Room,
  type MatrixClient
} from 'matrix-js-sdk'

import { emptyReadState } from '@/domain/readState'

import { MatrixRoomListReader } from './MatrixRoomListReader'

// « Advanced settings » of a room (Clément, 2026-11-20), kept in the global
// account data `app.twake.chat.room_notification_prefs`:
// `{ rooms: { "<roomId>": { follow_all_threads?: true, badge_every_message?: true } } }`,
// a room with both off removed from the map. A change made by another client
// or tab applies live.

const TYPE = 'app.twake.chat.room_notification_prefs'
const ROOM = '!room:twake.app'
const OTHER = '!other:twake.app'

/** A client whose global account data the test holds, as the sync would. */
function setUp(
  initial?: unknown,
  room: Room | null = null
): {
  reader: MatrixRoomListReader
  accountData: Map<string, unknown>
  setAccountData: jest.Mock
  notify: jest.Mock
} {
  const accountData = new Map<string, unknown>()
  if (initial !== undefined) accountData.set(TYPE, initial)
  const setAccountData = jest.fn().mockResolvedValue({})
  const client = {
    getUserId: () => '@me:twake.app',
    getRoom: (id: string) => (room?.roomId === id ? room : null),
    getAccountData: (type: string) =>
      accountData.has(type)
        ? { getContent: () => accountData.get(type) }
        : undefined,
    setAccountData
  }
  const notify = jest.fn()
  const reader = new MatrixRoomListReader(
    // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
    client as unknown as MatrixClient,
    {} as never,
    new Map(
      room ? [[room.roomId, { readState: emptyReadState(room.roomId) }]] : []
    ) as never,
    { pushRules: () => ({}) } as never,
    new Map(),
    () => new Map(),
    () => false,
    notify
  )
  return { reader, accountData, setAccountData, notify }
}

describe('MatrixRoomListReader, the advanced settings of a room', () => {
  it('reads the settings another client wrote', async () => {
    const { reader } = setUp({
      rooms: { [ROOM]: { follow_all_threads: true, badge_every_message: true } }
    })

    const flags = await reader.fetchRoomFlags(ROOM)
    expect(flags).toMatchObject({
      followAllThreads: true,
      badgeEveryMessage: true
    })
    // Off unless the push rule is there (D920): absent counts as off
    expect(flags.suppressRoomMention ?? false).toBe(false)
  })

  it('writes the room into the global account data, keeping the other rooms', async () => {
    const { reader, setAccountData } = setUp({
      rooms: { [OTHER]: { badge_every_message: true } }
    })

    const result = await reader.saveRoomNotificationPrefs(ROOM, {
      followAllThreads: true,
      suppressRoomMention: false,
      badgeEveryMessage: false,
      desktop: true,
      mobile: true
    })

    expect(result).toEqual({ ok: true })
    expect(setAccountData).toHaveBeenCalledWith(TYPE, {
      rooms: {
        [OTHER]: { badge_every_message: true },
        [ROOM]: { follow_all_threads: true }
      }
    })
  })

  it('removes the room from the map when both are switched off', async () => {
    const { reader, setAccountData } = setUp({
      rooms: {
        [ROOM]: { follow_all_threads: true },
        [OTHER]: { badge_every_message: true }
      }
    })

    await reader.saveRoomNotificationPrefs(ROOM, {
      followAllThreads: false,
      suppressRoomMention: false,
      badgeEveryMessage: false,
      desktop: true,
      mobile: true
    })

    expect(setAccountData).toHaveBeenCalledWith(TYPE, {
      rooms: { [OTHER]: { badge_every_message: true } }
    })
  })

  it('shows what was saved before the sync brings it back, and tells the screens', async () => {
    const { reader, notify } = setUp()

    await reader.saveRoomNotificationPrefs(ROOM, {
      followAllThreads: false,
      suppressRoomMention: false,
      badgeEveryMessage: true,
      desktop: true,
      mobile: true
    })

    expect(await reader.fetchRoomFlags(ROOM)).toMatchObject({
      badgeEveryMessage: true
    })
    expect(notify).toHaveBeenCalled()
  })

  it('follows a change made by another client after the save came back', async () => {
    const { reader, accountData } = setUp()
    await reader.saveRoomNotificationPrefs(ROOM, {
      followAllThreads: false,
      suppressRoomMention: false,
      badgeEveryMessage: true,
      desktop: true,
      mobile: true
    })
    // The sync echoes the save
    accountData.set(TYPE, { rooms: { [ROOM]: { badge_every_message: true } } })
    await reader.fetchRoomFlags(ROOM)

    // Another tab switches it off, then on for the threads
    accountData.set(TYPE, { rooms: { [ROOM]: { follow_all_threads: true } } })
    const flags = await reader.fetchRoomFlags(ROOM)

    expect(flags.badgeEveryMessage ?? false).toBe(false)
    expect(flags.followAllThreads).toBe(true)
  })

  it('keeps two rooms saved before the sync brought either back', async () => {
    const { reader, setAccountData } = setUp()

    await reader.saveRoomNotificationPrefs(ROOM, {
      followAllThreads: true,
      suppressRoomMention: false,
      badgeEveryMessage: false,
      desktop: true,
      mobile: true
    })
    await reader.saveRoomNotificationPrefs(OTHER, {
      followAllThreads: false,
      suppressRoomMention: false,
      badgeEveryMessage: true,
      desktop: true,
      mobile: true
    })

    expect(setAccountData).toHaveBeenLastCalledWith(TYPE, {
      rooms: {
        [ROOM]: { follow_all_threads: true },
        [OTHER]: { badge_every_message: true }
      }
    })
    expect(await reader.fetchRoomFlags(ROOM)).toMatchObject({
      followAllThreads: true
    })
    expect(await reader.fetchRoomFlags(OTHER)).toMatchObject({
      badgeEveryMessage: true
    })
  })

  it('says a refused write failed, and keeps the settings as they were', async () => {
    const { reader, setAccountData } = setUp()
    setAccountData.mockRejectedValue(new Error('M_FORBIDDEN'))

    const result = await reader.saveRoomNotificationPrefs(ROOM, {
      followAllThreads: true,
      suppressRoomMention: false,
      badgeEveryMessage: true,
      desktop: true,
      mobile: true
    })

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    const flags = await reader.fetchRoomFlags(ROOM)
    expect(flags.followAllThreads ?? false).toBe(false)
    expect(flags.badgeEveryMessage ?? false).toBe(false)
  })
})

const ME = '@me:twake.app'
const ALICE = '@alice:twake.app'

const reply = (eventId: string, threadRootId?: string): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM,
    sender: ALICE,
    type: EventType.RoomMessage,
    origin_server_ts: 1,
    content: {
      msgtype: 'm.text',
      body: 'hello',
      ...(threadRootId && {
        'm.relates_to': { rel_type: 'm.thread', event_id: threadRootId }
      })
    }
  })

/** A room with a thread of Alice the user never wrote in, two replies. */
const roomWithAliensThread = (): Room => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const room = new Room(ROOM, client, ME)
  room.createThread('$root', reply('$root'), [], false)
  room
    .getThread('$root')
    ?.addEvents([reply('$r0', '$root'), reply('$r1', '$root')], false)
  return room
}

describe('MatrixRoomListReader, the threads of a room that follows every thread', () => {
  it('reads a thread the user never wrote in as followed, with its replies unread', async () => {
    const { reader } = setUp(
      { rooms: { [ROOM]: { follow_all_threads: true } } },
      roomWithAliensThread()
    )

    const state = await reader.fetchRoomReadState(ROOM)

    expect(state?.threads).toEqual([
      expect.objectContaining({
        threadId: '$root',
        isParticipating: true,
        unreadCount: 2
      })
    ])
  })

  it('reads it as not followed once the switch is off, as before', async () => {
    const { reader } = setUp(undefined, roomWithAliensThread())

    const state = await reader.fetchRoomReadState(ROOM)

    expect(state?.threads).toEqual([
      expect.objectContaining({ threadId: '$root', isParticipating: false })
    ])
  })
})
