import {
  EventType,
  EventTimeline,
  MatrixError,
  type MatrixClient,
  MatrixEvent,
  Room,
  createClient
} from 'matrix-js-sdk'

import { MatrixRoomManagement } from './MatrixRoomManagement'
import { makeRoom, ME, ROOM_ID } from './testing'

// saveRoomSpace(roomId, spaceId | null): the room joins the space (Matrix
// spaces: m.space.child in the space, m.space.parent in the room), its former
// link goes, the join rules stay as they are

const NEW = '!new:twake.app'
const OLD = '!old:twake.app'

/** The room, with these parents already set (an empty content = removed). */
function roomWithParents(
  parents: Record<string, object>
): ReturnType<typeof makeRoom> {
  const room = makeRoom()
  room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents(
      Object.entries(parents).map(
        ([spaceId, content]) =>
          new MatrixEvent({
            type: 'm.space.parent',
            state_key: spaceId,
            sender: '@alice:twake.app',
            event_id: `$parent${spaceId}`,
            room_id: ROOM_ID,
            content
          })
      )
    )
  return room
}

interface SpaceSetup {
  /** The space lists the room in its m.space.child (what Element writes). */
  lists?: boolean
  /** The user may send m.space.child there (default yes). */
  mayAdd?: boolean
}

/** A real space of the client, as the sync gives it. */
function makeSpace(
  client: MatrixClient,
  id: string,
  { lists = false, mayAdd = true }: SpaceSetup
): Room {
  const space = new Room(id, client, ME)
  const state = (type: string, key: string, content: object): MatrixEvent =>
    new MatrixEvent({
      type,
      state_key: key,
      sender: ME,
      event_id: `$${type}${key}${id}`,
      room_id: id,
      content
    })
  space
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents([
      state('m.room.create', '', { type: 'm.space', creator: ME }),
      state('m.room.member', ME, { membership: 'join' }),
      state('m.room.power_levels', '', {
        users: { [ME]: mayAdd ? 100 : 0 },
        users_default: 0,
        state_default: 100
      }),
      ...(lists
        ? [state('m.space.child', ROOM_ID, { via: ['twake.app'] })]
        : [])
    ])
  return space
}

function setup(
  parents: Record<string, object>,
  fails?: (type: string, key: string, room: string) => boolean | number,
  spaces: Record<string, SpaceSetup> = {}
): {
  send: jest.SpiedFunction<MatrixClient['sendStateEvent']>
  rooms: MatrixRoomManagement
} {
  const fake = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: '@alice:twake.app'
  })
  const known = new Map(
    Object.entries(spaces).map(([id, space]): [string, Room] => [
      id,
      makeSpace(fake, id, space)
    ])
  )
  const room = roomWithParents(parents)
  const all = [room, ...known.values()]
  jest
    .spyOn(fake, 'getRoom')
    .mockImplementation(id =>
      id === ROOM_ID ? room : (known.get(String(id)) ?? null)
    )
  jest.spyOn(fake, 'getRooms').mockReturnValue(all)
  jest.spyOn(fake, 'getVisibleRooms').mockReturnValue(all)
  const send = jest.spyOn(fake, 'sendStateEvent').mockImplementation(((
    room: string,
    type: string,
    _c: object,
    key: string
  ) => {
    const failure = fails?.(type, key, room)
    if (!failure) return Promise.resolve({ event_id: '$e' })
    return Promise.reject(
      failure === true
        ? new MatrixError({ errcode: 'M_FORBIDDEN' }, 403)
        : new MatrixError({ errcode: 'M_UNKNOWN' }, failure)
    )
  }) as never)
  return { send, rooms: new MatrixRoomManagement(fake) }
}

describe('MatrixRoomManagement.saveRoomSpace', () => {
  it('links a room without a space: m.space.child in the space, m.space.parent in the room', async () => {
    const { send, rooms } = setup({})

    await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
      ok: true
    })

    expect(send.mock.calls).toEqual([
      [NEW, 'm.space.child', { via: ['twake.app'] }, ROOM_ID],
      [ROOM_ID, 'm.space.parent', { via: ['twake.app'], canonical: true }, NEW]
    ])
  })

  it('removes the former child and parent links, after the new ones are set', async () => {
    const { send, rooms } = setup({
      [OLD]: { via: ['twake.app'], canonical: true }
    })

    await rooms.saveRoomSpace(ROOM_ID, NEW)

    expect(send.mock.calls).toEqual([
      [NEW, 'm.space.child', { via: ['twake.app'] }, ROOM_ID],
      [ROOM_ID, 'm.space.parent', { via: ['twake.app'], canonical: true }, NEW],
      [OLD, 'm.space.child', {}, ROOM_ID],
      [ROOM_ID, 'm.space.parent', {}, OLD]
    ])
  })

  it('takes the room out of its space on null, and sends nothing without a former space', async () => {
    const linked = setup({ [OLD]: { via: ['twake.app'] } })
    const alone = setup({})

    await linked.rooms.saveRoomSpace(ROOM_ID, null)
    await expect(alone.rooms.saveRoomSpace(ROOM_ID, null)).resolves.toEqual({
      ok: true
    })

    expect(linked.send.mock.calls).toEqual([
      [OLD, 'm.space.child', {}, ROOM_ID],
      [ROOM_ID, 'm.space.parent', {}, OLD]
    ])
    expect(alone.send).not.toHaveBeenCalled()
  })

  it('ignores a parent that was already removed (empty content)', async () => {
    const { send, rooms } = setup({ [OLD]: {} })

    await rooms.saveRoomSpace(ROOM_ID, NEW)

    expect(send).toHaveBeenCalledTimes(2)
  })

  it('does nothing when the room is already in that space', async () => {
    const { send, rooms } = setup(
      { [NEW]: { via: ['twake.app'], canonical: true } },
      undefined,
      { [NEW]: { lists: true } }
    )

    await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
      ok: true
    })

    expect(send).not.toHaveBeenCalled()
  })

  it('never changes the join rules', async () => {
    const { send, rooms } = setup({ [OLD]: { via: ['twake.app'] } })

    await rooms.saveRoomSpace(ROOM_ID, NEW)

    expect(send.mock.calls.map(call => call[1])).not.toContain(
      'm.room.join_rules'
    )
  })

  it('answers forbidden and keeps the former link when the new space refuses', async () => {
    const { send, rooms } = setup(
      { [OLD]: { via: ['twake.app'] } },
      (type, key) => type === 'm.space.child' && key === ROOM_ID
    )

    await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
      ok: false,
      error: 'forbidden'
    })

    expect(send.mock.calls.map(call => call[0] + call[1])).toEqual([
      NEW + 'm.space.child'
    ])
  })

  describe('the former link is read from both sources', () => {
    it('moves a room that is in a space by its m.space.child alone (no m.space.parent in the room)', async () => {
      const { send, rooms } = setup({}, undefined, {
        [OLD]: { lists: true },
        [NEW]: {}
      })

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: true
      })

      expect(send.mock.calls).toContainEqual([
        NEW,
        'm.space.child',
        { via: ['twake.app'] },
        ROOM_ID
      ])
      expect(send.mock.calls).toContainEqual([
        OLD,
        'm.space.child',
        {},
        ROOM_ID
      ])
    })

    it('takes a room out of the space that lists it alone on null', async () => {
      const { send, rooms } = setup({}, undefined, { [OLD]: { lists: true } })

      await expect(rooms.saveRoomSpace(ROOM_ID, null)).resolves.toEqual({
        ok: true
      })

      expect(send.mock.calls).toContainEqual([
        OLD,
        'm.space.child',
        {},
        ROOM_ID
      ])
    })

    it('takes a room out of the space it alone declares as parent (no m.space.child there)', async () => {
      const { send, rooms } = setup(
        { [OLD]: { via: ['twake.app'] } },
        undefined,
        {
          [OLD]: {}
        }
      )

      await rooms.saveRoomSpace(ROOM_ID, null)

      expect(send.mock.calls).toContainEqual([
        ROOM_ID,
        'm.space.parent',
        {},
        OLD
      ])
    })

    it('clears both links of a space that is the parent and lists the room', async () => {
      const { send, rooms } = setup(
        { [OLD]: { via: ['twake.app'] } },
        undefined,
        {
          [OLD]: { lists: true }
        }
      )

      await rooms.saveRoomSpace(ROOM_ID, null)

      expect(send.mock.calls).toEqual([
        [OLD, 'm.space.child', {}, ROOM_ID],
        [ROOM_ID, 'm.space.parent', {}, OLD]
      ])
    })
  })

  describe('a second try converges', () => {
    it('removes a leftover link of another space even when the room is already in the target', async () => {
      const { send, rooms } = setup(
        { [NEW]: { via: ['twake.app'], canonical: true } },
        undefined,
        { [NEW]: { lists: true }, [OLD]: { lists: true } }
      )

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: true
      })

      expect(send.mock.calls).toContainEqual([
        OLD,
        'm.space.child',
        {},
        ROOM_ID
      ])
      expect(send.mock.calls.map(call => call[0])).not.toContain(NEW)
    })

    it('writes the missing m.space.child when the room already declares the space as parent', async () => {
      const { send, rooms } = setup(
        { [NEW]: { via: ['twake.app'], canonical: true } },
        undefined,
        { [NEW]: {} }
      )

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: true
      })

      expect(send.mock.calls).toContainEqual([
        NEW,
        'm.space.child',
        { via: ['twake.app'] },
        ROOM_ID
      ])
      expect(
        send.mock.calls.filter(
          call => Object.keys(call[2] as object).length === 0
        )
      ).toEqual([])
    })
  })

  describe('refuses before it writes', () => {
    it('answers forbidden and writes nothing when the user may not remove the room from the old space', async () => {
      const { send, rooms } = setup({}, undefined, {
        [OLD]: { lists: true, mayAdd: false },
        [NEW]: {}
      })

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: false,
        error: 'forbidden'
      })

      expect(send).not.toHaveBeenCalled()
    })

    it('answers forbidden and writes nothing on null when the old space refuses', async () => {
      const { send, rooms } = setup({}, undefined, {
        [OLD]: { lists: true, mayAdd: false }
      })

      await expect(rooms.saveRoomSpace(ROOM_ID, null)).resolves.toEqual({
        ok: false,
        error: 'forbidden'
      })

      expect(send).not.toHaveBeenCalled()
    })

    it('answers forbidden and writes nothing when the new space is one the user may not add to', async () => {
      const { send, rooms } = setup({}, undefined, {
        [OLD]: { lists: true },
        [NEW]: { mayAdd: false }
      })

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: false,
        error: 'forbidden'
      })

      expect(send).not.toHaveBeenCalled()
    })
  })

  describe('a space the client does not know (the user may not be a member)', () => {
    const childClear = (type: string, key: string, room: string): boolean =>
      room === OLD && type === 'm.space.child' && key === ROOM_ID
    const declared = { [OLD]: { via: ['twake.app'], canonical: true } }

    it('still clears the parent of the room and succeeds when the old space forbids the child clear', async () => {
      const { send, rooms } = setup(declared, childClear)

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: true
      })

      expect(send.mock.calls).toContainEqual([
        NEW,
        'm.space.child',
        { via: ['twake.app'] },
        ROOM_ID
      ])
      expect(send.mock.calls).toContainEqual([
        ROOM_ID,
        'm.space.parent',
        {},
        OLD
      ])
    })

    it('still fails on another error of the child clear', async () => {
      const { rooms } = setup(declared, (t, k, r) => childClear(t, k, r) && 500)

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toMatchObject({
        ok: false
      })
    })

    it('converges: once the parent is cleared a second try sends nothing', async () => {
      const first = setup(declared, childClear)
      await first.rooms.saveRoomSpace(ROOM_ID, NEW)
      const cleared = first.send.mock.calls.some(
        c => c[0] === ROOM_ID && c[1] === EventType.SpaceParent && c[3] === OLD
      )
      // the second try reads the state the first one left
      const second = setup(
        {
          [NEW]: { via: ['twake.app'], canonical: true },
          [OLD]: cleared ? {} : declared[OLD]
        },
        childClear,
        { [NEW]: { lists: true } }
      )
      await second.rooms.saveRoomSpace(ROOM_ID, NEW)

      expect(cleared).toBe(true)
      expect(second.send).not.toHaveBeenCalled()
    })
  })

  it('names the servers of the child room in m.space.child and those of the space in m.space.parent', async () => {
    const { send, rooms } = setup({}, undefined)
    const far = '!space:matrix.org'

    await rooms.saveRoomSpace(ROOM_ID, far)

    expect(send.mock.calls).toEqual([
      [far, 'm.space.child', { via: ['twake.app'] }, ROOM_ID],
      [
        ROOM_ID,
        'm.space.parent',
        { via: ['matrix.org', 'twake.app'], canonical: true },
        far
      ]
    ])
  })
})
