// The conversation with a person: every « write to X » button of the app ends
// in saveDirectRoom / fetchDirectRoomId, and must never make a second room
// when one with X already exists (bug seen on a real account, 2026-11-20).
import {
  createClient,
  EventType,
  MatrixError,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'

import { PAGE_ROOM_TYPE, VOICE_ROOM_TYPE } from '@/domain/extensions'

import { MatrixRoomManagement } from './MatrixRoomManagement'

const ME = '@alice:t'
const BOB = '@bob:t'
const CAROL = '@carol:t'
const DAY = 86_400_000
const NOW = Date.UTC(2026, 10, 20, 12)

type Membership = 'join' | 'invite' | 'leave'

/** A room as the sync gives it: real SDK room, state, then live timeline. */
interface Shape {
  id: string
  creator?: string
  /** Besides the user, joined. Default: Bob joined. */
  members?: Record<string, Membership>
  name?: string
  topic?: string
  /** The url of `m.room.avatar`. */
  avatar?: string
  /** The space of its `m.space.parent` link. */
  parent?: string
  /** The space of a removed link: `m.space.parent` with an empty content. */
  unlinkedFrom?: string
  /** A space: its `m.space.child` links, child room id to content (`{}`: removed). */
  children?: Record<string, object>
  /** `m.room.join_rules`. Default: `invite`; null: no such event (the spec reads invite). */
  joinRule?: string | null
  /** The `type` of `m.room.create` (space, voice room, broadcast). */
  type?: string
  /** When the room was made: its state events stand in the timeline then. */
  createdAt?: number
  /** Times of its `m.room.message`. */
  messages?: number[]
  /** Times of its `m.room.encrypted`. */
  encrypted?: number[]
  /** Sliding sync with lazy members: the other one known by the summary. */
  summary?: { heroes: string[]; joined: number }
  /** The membership of the user (the sync sets it). Default: joined. */
  mine?: Membership
  /** Who invited the user with `is_direct`, read on her join (its unsigned). */
  invitedBy?: string
}

async function makeRoom(
  client: ReturnType<typeof createClient>,
  shape: Shape
): Promise<Room> {
  const {
    id,
    creator = ME,
    members = { [BOB]: 'join' },
    createdAt = NOW - 30 * DAY,
    joinRule = 'invite'
  } = shape
  const room = new Room(id, client, ME)
  let n = 0
  const event = (
    type: string,
    ts: number,
    content: object,
    sender: string,
    stateKey?: string,
    unsigned?: object
  ): MatrixEvent =>
    new MatrixEvent({
      type,
      ...(stateKey !== undefined && { state_key: stateKey }),
      ...(unsigned && { unsigned }),
      sender,
      event_id: `$${id.slice(1, -2)}${String((n += 1))}`,
      room_id: id,
      origin_server_ts: ts,
      content
    })
  // The marks of a group (D679, class B), each set only when the shape has it
  const marks: [string, object | undefined, string?][] = [
    [
      EventType.RoomName,
      shape.name === undefined ? undefined : { name: shape.name }
    ],
    [EventType.RoomTopic, shape.topic ? { topic: shape.topic } : undefined],
    [EventType.RoomAvatar, shape.avatar ? { url: shape.avatar } : undefined],
    [
      EventType.SpaceParent,
      shape.parent ? { via: ['t'] } : undefined,
      shape.parent
    ],
    [
      EventType.SpaceParent,
      shape.unlinkedFrom ? {} : undefined,
      shape.unlinkedFrom
    ],
    [
      EventType.RoomJoinRules,
      joinRule === null ? undefined : { join_rule: joinRule }
    ],
    ...Object.entries(shape.children ?? {}).map(
      ([child, content]): [string, object, string] => [
        EventType.SpaceChild,
        content,
        child
      ]
    )
  ]
  // Synapse gives no prev_content / prev_sender on these joins: no is_direct
  // can be read from them
  const state = [
    event(
      EventType.RoomCreate,
      createdAt,
      { creator, room_version: '10', ...(shape.type && { type: shape.type }) },
      creator,
      ''
    ),
    event(
      EventType.RoomMember,
      createdAt,
      { membership: shape.mine ?? 'join' },
      shape.mine === 'invite' ? creator : ME,
      ME,
      shape.invitedBy === undefined
        ? undefined
        : {
            prev_content: { membership: 'invite', is_direct: true },
            prev_sender: shape.invitedBy
          }
    ),
    ...Object.entries(members).map(([userId, membership]) =>
      event(
        EventType.RoomMember,
        createdAt,
        { membership },
        membership === 'invite' ? creator : userId,
        userId
      )
    ),
    ...marks.flatMap(([type, content, stateKey = '']) =>
      content ? [event(type, createdAt, content, creator, stateKey)] : []
    )
  ]
  await room.addLiveEvents(state, { addToState: true })
  const talk = [
    ...(shape.messages ?? []).map(ts =>
      event(EventType.RoomMessage, ts, { msgtype: 'm.text', body: 'hi' }, BOB)
    ),
    ...(shape.encrypted ?? []).map(ts =>
      event(
        EventType.RoomMessageEncrypted,
        ts,
        { algorithm: 'm.megolm.v1.aes-sha2', ciphertext: 'x' },
        BOB
      )
    )
  ].sort((a, b) => a.getTs() - b.getTs())
  await room.addLiveEvents(talk, { addToState: false })
  if (shape.summary) {
    // What the sliding sync of the SDK calls with heroes and counts
    room.setMSC4186SummaryData(
      shape.summary.heroes.map(userId => ({ user_id: userId })),
      shape.summary.joined,
      0
    )
  }
  room.updateMyMembership(shape.mine ?? 'join')
  room.recalculate()
  return room
}

/**
 * The account of Alice: these rooms loaded by the sync, `direct` her local
 * `m.direct`, `server` what the homeserver answers when asked.
 */
async function account(
  shapes: Shape[],
  direct?: Record<string, string[]>,
  server: {
    direct?: Record<string, string[]>
    joined?: string[]
    /** The question that fails: the server copy of m.direct, or the joined rooms. */
    fails?: 'direct' | 'joined'
  } = {}
): Promise<{
  rooms: MatrixRoomManagement
  create: jest.SpyInstance
  save: jest.SpyInstance
  invite: jest.SpyInstance
}> {
  const fake = createClient({ baseUrl: 'https://matrix.twake.app', userId: ME })
  const loaded = await Promise.all(shapes.map(shape => makeRoom(fake, shape)))
  const byId = new Map(loaded.map(room => [room.roomId, room]))
  jest.spyOn(fake, 'getRooms').mockReturnValue(loaded)
  jest
    .spyOn(fake, 'getRoom')
    .mockImplementation(roomId => byId.get(roomId ?? '') ?? null)
  jest
    .spyOn(fake, 'getAccountData')
    .mockImplementation(type =>
      type === EventType.Direct && direct
        ? new MatrixEvent({ type, content: direct })
        : undefined
    )
  const down = new MatrixError({ errcode: 'M_UNKNOWN' }, 502)
  const askDirect = jest.spyOn(fake, 'getAccountDataFromServer')
  if (server.fails === 'direct') askDirect.mockRejectedValue(down)
  else askDirect.mockResolvedValue(server.direct ?? direct ?? null)
  const askJoined = jest.spyOn(fake, 'getJoinedRooms')
  if (server.fails === 'joined') askJoined.mockRejectedValue(down)
  else
    askJoined.mockResolvedValue({
      joined_rooms: server.joined ?? shapes.map(shape => shape.id)
    })
  const create = jest
    .spyOn(fake, 'createRoom')
    .mockResolvedValue({ room_id: '!new:t' })
  const save = jest.spyOn(fake, 'setAccountData').mockResolvedValue({})
  const invite = jest.spyOn(fake, 'invite').mockResolvedValue({})
  jest.spyOn(fake, 'getProfileInfo').mockResolvedValue({})
  return { rooms: new MatrixRoomManagement(fake), create, save, invite }
}

/** A space the user is in, of her and Carol, that lists this room as its child. */
function spaceListing(childId: string, content: object): Shape {
  return {
    id: '!space:t',
    type: 'm.space',
    name: 'Team',
    members: { [CAROL]: 'join' },
    children: { [childId]: content }
  }
}

/** Every room the user's writes of m.direct listed, whoever under. */
function listedInDirect(save: jest.SpyInstance): string[] {
  return save.mock.calls
    .filter(([type]) => type === EventType.Direct)
    .flatMap(([, content]) =>
      Object.values(content as Record<string, string[]>).flat()
    )
}

/** The rooms of the real account, 2026-11-20 (see the notes of the bug). */
const ROOM_A: Shape = { id: '!rooma:t', createdAt: NOW - 7 * DAY }
const ROOM_B: Shape = {
  id: '!roomb:t',
  createdAt: NOW - 230 * DAY,
  messages: [NOW - 40 * DAY, NOW - 10 * DAY]
}
const ROOM_C: Shape = {
  id: '!roomc:t',
  creator: BOB,
  createdAt: NOW - 60 * DAY,
  messages: [NOW - 2 * DAY, NOW - 3_600_000]
}
const ROOM_D: Shape = {
  id: '!roomd:t',
  name: 'test notifications',
  messages: [NOW - 60_000]
}
const ROOM_E: Shape = {
  id: '!roome:t',
  name: 'encrypted notifications',
  encrypted: [NOW - 30_000]
}
const IN_DIRECT = { [BOB]: ['!rooma:t'] }

describe('the conversation with a person (saveDirectRoom, fetchDirectRoomId)', () => {
  it('opens the room of two with the latest message, never an empty one of m.direct nor a named group (real account)', async () => {
    const orders = [
      [ROOM_C, ROOM_B, ROOM_A, ROOM_D, ROOM_E],
      [ROOM_E, ROOM_D, ROOM_A, ROOM_B, ROOM_C]
    ]

    for (const order of orders) {
      const { rooms, create } = await account(order, IN_DIRECT)

      await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
        ok: true,
        roomId: '!roomc:t'
      })
      expect(create).not.toHaveBeenCalled()
    }
  })

  it('reads that same room as the conversation with them, without making one', async () => {
    const { rooms, create } = await account(
      [ROOM_C, ROOM_B, ROOM_A, ROOM_D, ROOM_E],
      IN_DIRECT
    )

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!roomc:t')
    expect(create).not.toHaveBeenCalled()
  })

  it('opens the room with messages missing from m.direct before the empty one m.direct lists', async () => {
    const { rooms, create } = await account(
      [ROOM_B, ROOM_A, ROOM_D, ROOM_E],
      IN_DIRECT
    )

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!roomb:t'
    })
    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!roomb:t')
    expect(create).not.toHaveBeenCalled()
  })

  it('opens the room of m.direct with the latest message, wherever m.direct and the sync list it, and leaves m.direct as it is', async () => {
    const latest: Shape = { id: '!latest:t', messages: [NOW - DAY] }
    const older: Shape = { id: '!older:t', messages: [NOW - 5 * DAY] }
    const empty: Shape = { id: '!empty:t', createdAt: NOW - 3_600_000 }
    const orders = [
      [latest, older, empty],
      [empty, older, latest]
    ]

    for (const order of orders) {
      const { rooms, save } = await account(order, {
        [BOB]: order.map(shape => shape.id)
      })

      await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
        ok: true,
        roomId: '!latest:t'
      })
      await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!latest:t')
      expect(save).not.toHaveBeenCalled()
    }
  })

  // Flagged first (D679 migrated m.direct to the canonical room; an archived
  // pair stays a group of two and must not take over with a later message)

  it('opens the room of m.direct that has a message before a newer unnamed room of two', async () => {
    const flagged: Shape = {
      id: '!flagged:t',
      createdAt: NOW - 120 * DAY,
      messages: [NOW - 90 * DAY]
    }
    const archived: Shape = { id: '!archived:t', messages: [NOW - 60_000] }
    const orders = [
      [flagged, archived],
      [archived, flagged]
    ]

    for (const order of orders) {
      const { rooms, create } = await account(order, {
        [BOB]: ['!flagged:t']
      })

      await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
        ok: true,
        roomId: '!flagged:t'
      })
      await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!flagged:t')
      expect(create).not.toHaveBeenCalled()
    }
  })

  it('opens the room of a readable is_direct invitation that has a message before a newer unnamed room of two', async () => {
    const invited: Shape = {
      id: '!invited:t',
      creator: BOB,
      invitedBy: BOB,
      createdAt: NOW - 120 * DAY,
      messages: [NOW - 90 * DAY]
    }
    const archived: Shape = { id: '!archived:t', messages: [NOW - 60_000] }

    const { rooms, create } = await account([archived, invited])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!invited:t'
    })
    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!invited:t')
    expect(create).not.toHaveBeenCalled()
  })

  it.each<[string, Partial<Shape>]>([
    ['empty', {}],
    ['with a message at the same time', { messages: [NOW - DAY] }]
  ])(
    'opens the first room m.direct lists (the oldest) when two of its rooms are %s, whatever the sync order',
    async (_, talk) => {
      const first: Shape = { id: '!first:t', ...talk }
      const second: Shape = { id: '!second:t', ...talk }

      for (const listed of [
        ['!first:t', '!second:t'],
        ['!second:t', '!first:t']
      ]) {
        for (const order of [
          [first, second],
          [second, first]
        ]) {
          const { rooms, create } = await account(order, { [BOB]: listed })

          await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
            ok: true,
            roomId: listed[0]
          })
          await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe(listed[0])
          expect(create).not.toHaveBeenCalled()
        }
      }
    }
  )

  it('opens an unnamed room of two whose space link was removed (an m.space.parent with an empty content)', async () => {
    const { rooms, create } = await account([
      { id: '!unlinked:t', unlinkedFrom: '!space:t', messages: [NOW - DAY] }
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!unlinked:t'
    })
    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!unlinked:t')
    expect(create).not.toHaveBeenCalled()
  })

  it('opens an unnamed room of two whose child link in a space was removed (an m.space.child with an empty content)', async () => {
    const { rooms, create } = await account([
      { id: '!unlisted:t', messages: [NOW - DAY] },
      spaceListing('!unlisted:t', {})
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!unlisted:t'
    })
    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!unlisted:t')
    expect(create).not.toHaveBeenCalled()
  })

  it('still finds the room with them when m.direct also lists a room the sync has not loaded (an old one they left)', async () => {
    const { rooms, create } = await account([ROOM_C], {
      [BOB]: ['!old:t', '!roomc:t']
    })

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!roomc:t')
    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!roomc:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('counts an encrypted message as a message', async () => {
    const secret: Shape = { id: '!secret:t', encrypted: [NOW - 3_600_000] }
    const clear: Shape = { id: '!clear:t', messages: [NOW - 2 * DAY] }
    const { rooms } = await account([secret, clear], {
      [BOB]: ['!secret:t', '!clear:t']
    })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!secret:t'
    })
  })

  it('opens an unnamed room of two they made without is_direct', async () => {
    const { rooms, create } = await account([ROOM_C])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!roomc:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('takes an empty room name for no name', async () => {
    const { rooms, create } = await account([
      { id: '!blank:t', name: '', messages: [NOW - DAY] }
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!blank:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('opens a room of two whose other member is known by the summary alone (lazy members)', async () => {
    const { rooms, create } = await account([
      {
        id: '!lazy:t',
        members: {},
        // No message of Bob: his member event would come with it
        summary: { heroes: [BOB], joined: 2 }
      }
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!lazy:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('opens a room of two where they are invited and have not joined yet', async () => {
    const { rooms, create } = await account([
      { id: '!asked:t', members: { [BOB]: 'invite' } }
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!asked:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('opens a room where they still are before a later one they left, without asking them back', async () => {
    const left: Shape = {
      id: '!left:t',
      members: { [BOB]: 'leave' },
      messages: [NOW - 60_000]
    }
    const { rooms, create, invite } = await account([left, ROOM_C], {
      [BOB]: ['!left:t']
    })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!roomc:t'
    })
    expect(invite).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })

  // The click writes what it opens (Clément, 2026-11-20): little by little the
  // old rooms of two become the conversations every client reads

  it('lists the room of two it opens in m.direct under them, after their other rooms, the server copy kept', async () => {
    const { rooms, save } = await account(
      [ROOM_A, ROOM_C],
      { [CAROL]: ['!carolroom:t'], [BOB]: ['!rooma:t'] },
      {
        // A conversation another device listed, not synced here yet
        direct: {
          [CAROL]: ['!carolroom:t'],
          '@dave:t': ['!daveroom:t'],
          [BOB]: ['!rooma:t']
        }
      }
    )

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!roomc:t'
    })
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith(EventType.Direct, {
      [CAROL]: ['!carolroom:t'],
      '@dave:t': ['!daveroom:t'],
      [BOB]: ['!rooma:t', '!roomc:t']
    })
  })

  it('lists the room of their is_direct invitation it opens in m.direct when it has no entry for them', async () => {
    const { rooms, save } = await account(
      [{ id: '!bobdm:t', creator: BOB, invitedBy: BOB, messages: [NOW - DAY] }],
      { [CAROL]: ['!carolroom:t'] }
    )

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!bobdm:t'
    })
    expect(save).toHaveBeenCalledWith(EventType.Direct, {
      [CAROL]: ['!carolroom:t'],
      [BOB]: ['!bobdm:t']
    })
  })

  it('writes nothing when m.direct already lists the room it opens under them', async () => {
    const { rooms, save } = await account([ROOM_A, ROOM_C], {
      [BOB]: ['!rooma:t', '!roomc:t']
    })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!roomc:t'
    })
    expect(save).not.toHaveBeenCalled()
  })

  it('opens the room anyway when listing it in m.direct fails', async () => {
    const { rooms, save, create } = await account([ROOM_A, ROOM_C], IN_DIRECT)
    save.mockRejectedValue(new MatrixError({ errcode: 'M_UNKNOWN' }, 502))

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!roomc:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('opens the room anyway when the server copy of m.direct cannot be read for the write', async () => {
    const { rooms, create } = await account([ROOM_A, ROOM_C], IN_DIRECT, {
      fails: 'direct'
    })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!roomc:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('only reads when asked which room is the conversation (fetchDirectRoomId writes nothing)', async () => {
    const { rooms, save, create, invite } = await account(
      [ROOM_A, ROOM_C],
      IN_DIRECT
    )

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!roomc:t')
    expect(save).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
    expect(invite).not.toHaveBeenCalled()
  })

  it('takes a room of two with no join rule for invite-only, the default of the spec', async () => {
    const { rooms, create } = await account([
      { id: '!norule:t', joinRule: null, messages: [NOW - DAY] }
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!norule:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('opens their room of an is_direct invitation that m.direct lacks, even named', async () => {
    const { rooms, create } = await account([
      {
        id: '!bobdm:t',
        creator: BOB,
        invitedBy: BOB,
        name: 'Bob',
        messages: [NOW - DAY]
      }
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!bobdm:t'
    })
    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!bobdm:t')
    expect(create).not.toHaveBeenCalled()
  })

  it('never opens the is_direct conversation of someone else for them, even with a later message', async () => {
    const { rooms } = await account([
      {
        id: '!caroldm:t',
        creator: CAROL,
        invitedBy: CAROL,
        members: { [CAROL]: 'join' },
        messages: [NOW - 60_000]
      },
      {
        id: '!bobdm:t',
        creator: BOB,
        invitedBy: BOB,
        name: 'Bob',
        messages: [NOW - DAY]
      }
    ])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!bobdm:t'
    })
    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!bobdm:t')
  })

  it('asks them back into their is_direct room when m.direct has no entry for them, and lists it there (D357)', async () => {
    const { rooms, create, invite, save } = await account(
      [
        {
          id: '!bobdm:t',
          creator: BOB,
          invitedBy: BOB,
          members: { [BOB]: 'leave' },
          messages: [NOW - DAY]
        }
      ],
      { [CAROL]: ['!carolroom:t'] }
    )

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!bobdm:t'
    })
    expect(invite).toHaveBeenCalledWith('!bobdm:t', BOB)
    expect(save).toHaveBeenCalledWith(EventType.Direct, {
      [CAROL]: ['!carolroom:t'],
      [BOB]: ['!bobdm:t']
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('asks the server before making a room: a joined room of its m.direct the sync has not loaded is opened', async () => {
    const { rooms, create } = await account([], undefined, {
      direct: { [BOB]: ['!far:t'] },
      joined: ['!other:t', '!far:t']
    })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!far:t'
    })
    expect(create).not.toHaveBeenCalled()
  })

  // Guards against a rule wider than the need: green before the fix too

  it('never opens a named room of two: with only those, a new room is made', async () => {
    const { rooms, create } = await account([ROOM_D, ROOM_E])

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBeNull()
    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!new:t'
    })
    expect(create).toHaveBeenCalled()
  })

  it.each([
    ['a space', 'm.space'],
    ['a voice room', VOICE_ROOM_TYPE],
    ['a broadcast', PAGE_ROOM_TYPE]
  ])('never opens %s of two', async (_, type) => {
    const { rooms, create } = await account([
      { id: '!typed:t', type, messages: [NOW - DAY] }
    ])

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBeNull()
    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!new:t'
    })
    expect(create).toHaveBeenCalled()
  })

  // The other marks of a group (D679, class B): red until the rule checks them
  it.each<[string, Partial<Shape>]>([
    ['a topic', { topic: 'Plans for Q1' }],
    ['an avatar', { avatar: 'mxc://t/picture' }],
    ['a link to a space', { parent: '!space:t' }],
    ['the join rule public', { joinRule: 'public' }],
    ['the join rule knock', { joinRule: 'knock' }],
    [
      'the join rule restricted (members of a space)',
      { joinRule: 'restricted' }
    ]
  ])(
    'never opens an unnamed room of two with %s: a new room is made',
    async (_, mark) => {
      const { rooms, create } = await account([
        { id: '!group:t', messages: [NOW - DAY], ...mark }
      ])

      await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBeNull()
      await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
        ok: true,
        roomId: '!new:t'
      })
      expect(create).toHaveBeenCalled()
    }
  )

  // A channel of a space, listed by the space alone (no m.space.parent in the
  // room, as older clients made them): Clément, 2026-11-20, case 13d
  it('never opens an unnamed room of two that a space lists as its child: a new room is made, and m.direct never lists the channel', async () => {
    const { rooms, create, save } = await account([
      { id: '!childonly:t', messages: [NOW - DAY] },
      spaceListing('!childonly:t', { via: ['t'] })
    ])

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBeNull()
    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!new:t'
    })
    expect(create).toHaveBeenCalled()
    expect(listedInDirect(save)).not.toContain('!childonly:t')
  })

  it('opens their unnamed room of two over a newer one a space lists as its child', async () => {
    const { rooms, create, save } = await account([
      { id: '!group:t', messages: [NOW - 10 * DAY] },
      { id: '!childonly:t', messages: [NOW - 60_000] },
      spaceListing('!childonly:t', { via: ['t'] })
    ])

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBe('!group:t')
    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!group:t'
    })
    expect(create).not.toHaveBeenCalled()
    expect(listedInDirect(save)).not.toContain('!childonly:t')
  })

  it('never opens an unnamed room of three, nor a room of two with someone else', async () => {
    const { rooms, create } = await account([
      {
        id: '!three:t',
        members: { [BOB]: 'join', [CAROL]: 'join' },
        messages: [NOW - DAY]
      },
      { id: '!carol:t', members: { [CAROL]: 'join' }, messages: [NOW - DAY] }
    ])

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBeNull()
    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!new:t'
    })
    expect(create).toHaveBeenCalled()
  })

  it('never opens a room of two the user is only invited to', async () => {
    const { rooms } = await account([
      { id: '!pending:t', creator: BOB, mine: 'invite', messages: [NOW - DAY] }
    ])

    await expect(rooms.fetchDirectRoomId(BOB)).resolves.toBeNull()
    await expect(rooms.saveDirectRoom(BOB)).resolves.not.toEqual({
      ok: true,
      roomId: '!pending:t'
    })
  })

  it('makes a room when the server lists only rooms the user left', async () => {
    const { rooms, create } = await account([], undefined, {
      direct: { [BOB]: ['!gone:t'] },
      joined: []
    })

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!new:t'
    })
    expect(create).toHaveBeenCalled()
  })
})

describe('a new conversation with a person (saveDirectRoom)', () => {
  /** What the room was asked to be made with. */
  function madeWith(create: jest.SpyInstance): {
    is_direct?: boolean
    invite?: string[]
    power_level_content_override?: { events?: Record<string, number> }
    initial_state?: { type: string }[]
  } {
    expect(create).toHaveBeenCalledTimes(1)
    return (create.mock.calls[0] as [object])[0]
  }

  it('invites the person to a room marked direct, so their client reads it as the conversation', async () => {
    const { rooms, create } = await account([])

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: true,
      roomId: '!new:t'
    })
    const options = madeWith(create)
    expect(options.is_direct).toBe(true)
    expect(options.invite).toEqual([BOB])
  })

  it('lets either of the two start a call in it (D25)', async () => {
    const { rooms, create } = await account([])

    await rooms.saveDirectRoom(BOB)

    expect(
      madeWith(create).power_level_content_override?.events?.[
        'org.matrix.msc3401.call.member'
      ]
    ).toBe(0)
  })

  it.each([
    ['no choice', undefined],
    ['the clear asked', { isEncrypted: false }]
  ])('starts in the clear with %s (D203)', async (_, options) => {
    const { rooms, create } = await account([])

    await rooms.saveDirectRoom(BOB, options)

    expect(
      (madeWith(create).initial_state ?? []).map(event => event.type)
    ).not.toContain(EventType.RoomEncryption)
  })

  it('is encrypted from the start when asked (D203)', async () => {
    const { rooms, create } = await account([])

    await rooms.saveDirectRoom(BOB, { isEncrypted: true })

    expect(
      (madeWith(create).initial_state ?? []).map(event => event.type)
    ).toContain(EventType.RoomEncryption)
  })

  it('answers an error when the room cannot be made, and lists nothing in m.direct', async () => {
    const { rooms, create, save } = await account([])
    create.mockRejectedValue(
      new MatrixError({ errcode: 'M_FORBIDDEN', error: 'no' }, 403)
    )

    await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
      ok: false,
      error: 'forbidden'
    })
    expect(save).not.toHaveBeenCalled()
  })

  it.each([
    ['its copy of m.direct', 'direct' as const],
    ['the rooms the user joined', 'joined' as const]
  ])(
    'answers an error and makes no room when the server cannot tell %s (D758)',
    async (_, fails) => {
      const { rooms, create } = await account([], undefined, { fails })

      await expect(rooms.saveDirectRoom(BOB)).resolves.toEqual({
        ok: false,
        error: 'request_failed'
      })
      expect(create).not.toHaveBeenCalled()
    }
  )
})
