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
// link goes, and a restricted join rule that named a former space follows

const NEW = '!new:twake.app'
const OLD = '!old:twake.app'

/** The room, with these parents already set (an empty content = removed). */
function roomWithParents(
  parents: Record<string, object>,
  joinRules?: JoinRulesSetup
): ReturnType<typeof makeRoom> {
  const room = makeRoom()
  const state = (type: string, key: string, content: object): MatrixEvent =>
    new MatrixEvent({
      type,
      state_key: key,
      sender: ME,
      event_id: `$${type}${key}`,
      room_id: ROOM_ID,
      content
    })
  room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents([
      ...Object.entries(parents).map(([spaceId, content]) =>
        state('m.space.parent', spaceId, content)
      ),
      ...(joinRules
        ? [
            state('m.room.create', '', { creator: ME }),
            state('m.room.join_rules', '', joinRules.content),
            state('m.room.member', ME, { membership: 'join' }),
            state('m.room.power_levels', '', {
              users: { [ME]: joinRules.mayEdit === false ? 0 : 100 },
              users_default: 0,
              state_default: 100
            })
          ]
        : [])
    ])
  return room
}

interface JoinRulesSetup {
  /** The live m.room.join_rules content of the room. */
  content: object
  /** The user may send m.room.join_rules there (default yes). */
  mayEdit?: boolean
}

interface SpaceSetup {
  /** The space lists the room in its m.space.child (what Element writes). */
  lists?: boolean
  /** The user may send m.space.child there (default yes). */
  mayAdd?: boolean
  /** The membership of the user in the space (default 'join'). */
  membership?: 'join' | 'leave'
}

/** A real space of the client, as the sync gives it. */
function makeSpace(
  client: MatrixClient,
  id: string,
  { lists = false, mayAdd = true, membership = 'join' }: SpaceSetup
): Room {
  const space = new Room(id, client, ME)
  jest.spyOn(space, 'getMyMembership').mockReturnValue(membership)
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

function setupWithClient(
  parents: Record<string, object>,
  fails?: (
    type: string,
    key: string,
    room: string
  ) => boolean | number | string,
  spaces: Record<string, SpaceSetup> = {},
  joinRules?: JoinRulesSetup
): {
  send: jest.SpiedFunction<MatrixClient['sendStateEvent']>
  rooms: MatrixRoomManagement
  client: MatrixClient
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
  const room = roomWithParents(parents, joinRules)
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
    if (typeof failure === 'string') {
      return Promise.reject(new MatrixError({ errcode: failure }, 404))
    }
    return Promise.reject(
      failure === true
        ? new MatrixError({ errcode: 'M_FORBIDDEN' }, 403)
        : new MatrixError({ errcode: 'M_UNKNOWN' }, failure)
    )
  }) as never)
  return { send, rooms: new MatrixRoomManagement(fake), client: fake }
}

function setup(
  ...args: Parameters<typeof setupWithClient>
): Omit<ReturnType<typeof setupWithClient>, 'client'> {
  const { send, rooms } = setupWithClient(...args)
  return { send, rooms }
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

  // order: the parent clear goes before the best-effort child clear of a space
  // the client does not know (an order, not a need: it lets the convergence
  // not depend on the errcode of the child clear)
  it('removes the former parent and child links, after the new ones are set', async () => {
    const { send, rooms } = setup({
      [OLD]: { via: ['twake.app'], canonical: true }
    })

    await rooms.saveRoomSpace(ROOM_ID, NEW)

    expect(send.mock.calls).toEqual([
      [NEW, 'm.space.child', { via: ['twake.app'] }, ROOM_ID],
      [ROOM_ID, 'm.space.parent', { via: ['twake.app'], canonical: true }, NEW],
      [ROOM_ID, 'm.space.parent', {}, OLD],
      [OLD, 'm.space.child', {}, ROOM_ID]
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
      [ROOM_ID, 'm.space.parent', {}, OLD],
      [OLD, 'm.space.child', {}, ROOM_ID]
    ])
    expect(alone.send).not.toHaveBeenCalled()
  })

  describe('the child clear of a space the client does not know is best effort', () => {
    const childClear = (errcode: string) => (type: string, key: string) =>
      type === 'm.space.child' && key === ROOM_ID ? errcode : false

    it.each(['M_FORBIDDEN', 'M_NOT_FOUND'])(
      'goes on when it answers %s',
      async errcode => {
        const { send, rooms } = setup(
          { [OLD]: { via: ['twake.app'] } },
          (type, key, room) =>
            room === OLD ? childClear(errcode)(type, key) : false
        )

        await expect(rooms.saveRoomSpace(ROOM_ID, null)).resolves.toEqual({
          ok: true
        })

        expect(send.mock.calls).toEqual([
          [ROOM_ID, 'm.space.parent', {}, OLD],
          [OLD, 'm.space.child', {}, ROOM_ID]
        ])
      }
    )

    it('fails on any other answer, the parent already cleared', async () => {
      const { send, rooms } = setup(
        { [OLD]: { via: ['twake.app'] } },
        (type, key, room) =>
          room === OLD ? childClear('M_LIMIT_EXCEEDED')(type, key) : false
      )

      await expect(rooms.saveRoomSpace(ROOM_ID, null)).resolves.toEqual(
        expect.objectContaining({ ok: false })
      )

      expect(send.mock.calls[0]).toEqual([ROOM_ID, 'm.space.parent', {}, OLD])
    })

    it('never forgives the clear of the parent of the room', async () => {
      const { send, rooms } = setup(
        { [OLD]: { via: ['twake.app'] } },
        (type, _key, room) => type === 'm.space.parent' && room === ROOM_ID
      )

      await expect(rooms.saveRoomSpace(ROOM_ID, null)).resolves.toEqual({
        ok: false,
        error: 'forbidden'
      })

      expect(send).toHaveBeenCalledTimes(1)
    })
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

  it('never changes the join rules of a room that is not restricted', async () => {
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

    it('answers forbidden and writes nothing when the target lists the room but the user may not write the missing parent there', async () => {
      const { send, rooms } = setup({}, undefined, {
        [NEW]: { lists: true, mayAdd: false }
      })

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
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

  describe('a space the user has left (known to the archive, not joined)', () => {
    const declared = { [OLD]: { via: ['twake.app'], canonical: true } }
    const childClear = (type: string, key: string, room: string): boolean =>
      room === OLD && type === 'm.space.child' && key === ROOM_ID
    const parentClear = [ROOM_ID, 'm.space.parent', {}, OLD]

    it('is cleared best effort: a forbidden child clear still succeeds, the parent clear is sent', async () => {
      const { send, rooms } = setup(declared, childClear, {
        [OLD]: { lists: true, membership: 'leave' },
        [NEW]: {}
      })

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: true
      })

      expect(send.mock.calls).toContainEqual(parentClear)
      expect(send.mock.calls).toContainEqual([
        OLD,
        'm.space.child',
        {},
        ROOM_ID
      ])
    })

    it('succeeds with both clears when the server accepts them', async () => {
      const { send, rooms } = setup(declared, undefined, {
        [OLD]: { lists: true, membership: 'leave' },
        [NEW]: {}
      })

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: true
      })

      expect(send.mock.calls).toContainEqual(parentClear)
      expect(send.mock.calls).toContainEqual([
        OLD,
        'm.space.child',
        {},
        ROOM_ID
      ])
    })

    it('does not refuse locally on its frozen state, even without the right to write there', async () => {
      const { send, rooms } = setup(declared, undefined, {
        [OLD]: { lists: true, mayAdd: false, membership: 'leave' },
        [NEW]: {}
      })

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: true
      })

      expect(send.mock.calls).toContainEqual(parentClear)
    })

    it('is not read for its listing: a left space that lists the room but is not declared is not a link', async () => {
      const { send, rooms } = setup({}, undefined, {
        [OLD]: { lists: true, membership: 'leave' },
        [NEW]: {}
      })

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: true
      })

      expect(send.mock.calls.map(call => call[0])).not.toContain(OLD)
    })

    it('leaves a left target space to the server: no local refusal', async () => {
      const { send, rooms } = setup({}, undefined, {
        [NEW]: { mayAdd: false, membership: 'leave' }
      })

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: true
      })

      expect(send).toHaveBeenCalledTimes(2)
    })
  })

  describe('the child clear of a space the client does not know', () => {
    const declared = { [OLD]: { via: ['twake.app'], canonical: true } }
    const childClear = (type: string, key: string, room: string): boolean =>
      room === OLD && type === 'm.space.child' && key === ROOM_ID

    it('ignores M_NOT_FOUND (a purged or never seen space): ok and the parent is cleared', async () => {
      const { send, rooms } = setup(
        declared,
        (t, k, r) => childClear(t, k, r) && 'M_NOT_FOUND'
      )

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: true
      })

      expect(send.mock.calls).toContainEqual([
        ROOM_ID,
        'm.space.parent',
        {},
        OLD
      ])
    })

    it('still fails on a 500', async () => {
      const { rooms } = setup(declared, (t, k, r) => childClear(t, k, r) && 500)

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toMatchObject({
        ok: false
      })
    })

    it('clears the parent of the room before the child of the space', async () => {
      const { send, rooms } = setup(declared)

      await rooms.saveRoomSpace(ROOM_ID, NEW)

      const targets = send.mock.calls.map(call => call[0] + call[1])
      expect(targets.indexOf(ROOM_ID + 'm.space.parent')).toBeGreaterThan(-1)
      expect(targets.lastIndexOf(ROOM_ID + 'm.space.parent')).toBeLessThan(
        targets.indexOf(OLD + 'm.space.child')
      )
    })
  })

  describe('rooms the client knows without state', () => {
    /** A room of the client whose live timeline has no state yet. */
    const stateless = (id: string): Room => {
      const room = new Room(id, createClient({ baseUrl: 'https://x' }), ME)
      jest.spyOn(room.getLiveTimeline(), 'getState').mockReturnValue(undefined)
      jest.spyOn(room, 'getMyMembership').mockReturnValue('join')
      return room
    }

    function rawSetup(
      rooms: Room[],
      get: (id: string) => Room | null
    ): ReturnType<typeof setup> {
      const { send, rooms: management, client } = setupWithClient({})
      jest.spyOn(client, 'getRoom').mockImplementation(id => get(String(id)))
      jest.spyOn(client, 'getRooms').mockReturnValue(rooms)
      return { send, rooms: management }
    }

    it('links a room the client does not know yet, and finds the space that lists it', async () => {
      const client = createClient({
        baseUrl: 'https://matrix.twake.app',
        userId: ME
      })
      const old = makeSpace(client, OLD, { lists: true })
      const { send, rooms } = rawSetup([old], id => (id === OLD ? old : null))

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: true
      })

      expect(send.mock.calls).toEqual([
        [NEW, 'm.space.child', { via: ['twake.app'] }, ROOM_ID],
        [
          ROOM_ID,
          'm.space.parent',
          { via: ['twake.app'], canonical: true },
          NEW
        ],
        [OLD, 'm.space.child', {}, ROOM_ID]
      ])
    })

    it('moves a room whose own state is not loaded', async () => {
      const room = stateless(ROOM_ID)
      const { send, rooms } = rawSetup([room], id =>
        id === ROOM_ID ? room : null
      )

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: true
      })

      expect(send).toHaveBeenCalledTimes(2)
    })

    it('ignores a space of the client that has no state yet', async () => {
      const ghost = stateless('!ghost:twake.app')
      const { send, rooms } = rawSetup([ghost], id =>
        id === ghost.roomId ? ghost : null
      )

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: true
      })

      expect(send).toHaveBeenCalledTimes(2)
    })

    it('answers forbidden and writes nothing when the target space has no state to prove the right', async () => {
      const target = stateless(NEW)
      const { send, rooms } = rawSetup([target], id =>
        id === NEW ? target : null
      )

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: false,
        error: 'forbidden'
      })

      expect(send).not.toHaveBeenCalled()
    })
  })

  describe('the child clear of a former space', () => {
    const declared = { [OLD]: { via: ['twake.app'], canonical: true } }
    const childClear = (type: string, key: string, room: string): boolean =>
      room === OLD && type === 'm.space.child' && key === ROOM_ID

    it('is not sent to a known space that does not list the room: only the parent goes', async () => {
      const { send, rooms } = setup(declared, undefined, {
        [OLD]: {},
        [NEW]: { lists: true }
      })

      await rooms.saveRoomSpace(ROOM_ID, NEW)

      expect(send.mock.calls).toEqual([
        [
          ROOM_ID,
          'm.space.parent',
          { via: ['twake.app'], canonical: true },
          NEW
        ],
        [ROOM_ID, 'm.space.parent', {}, OLD]
      ])
    })

    it('is not ignored when a known space that lists the room refuses it', async () => {
      const { send, rooms } = setup(declared, childClear, {
        [OLD]: { lists: true },
        [NEW]: {}
      })

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: false,
        error: 'forbidden'
      })

      expect(send.mock.calls).not.toContainEqual([
        ROOM_ID,
        'm.space.parent',
        {},
        OLD
      ])
    })
  })

  describe('a refusal of the server', () => {
    it('answers forbidden when the target child write is refused, and another error is no refusal', async () => {
      const refused = setup(
        {},
        (type, key) => type === 'm.space.child' && !!key
      )
      const broken = setup({}, type => type === 'm.space.child' && 500)

      await expect(refused.rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: false,
        error: 'forbidden'
      })
      const result = await broken.rooms.saveRoomSpace(ROOM_ID, NEW)

      expect(result).toMatchObject({ ok: false })
      expect(result).not.toEqual({ ok: false, error: 'forbidden' })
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

describe('MatrixRoomManagement.saveRoomSpace: the restricted join rule follows the room', () => {
  const entry = (room_id: string): object => ({
    type: 'm.room_membership',
    room_id
  })
  const restricted = (
    allow: object[],
    join_rule = 'restricted'
  ): JoinRulesSetup => ({ content: { join_rule, allow } })
  const parents = { [OLD]: { via: ['twake.app'], canonical: true } }
  const spaces = { [OLD]: { lists: true }, [NEW]: {} }
  const rulesWrites = (send: ReturnType<typeof setup>['send']): unknown[][] =>
    send.mock.calls.filter(call => call[1] === EventType.RoomJoinRules)

  it('replaces the entry of the former space by the target space', async () => {
    const { send, rooms } = setup(
      parents,
      undefined,
      spaces,
      restricted([entry(OLD)])
    )

    await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
      ok: true
    })

    expect(rulesWrites(send)).toEqual([
      [
        ROOM_ID,
        'm.room.join_rules',
        { join_rule: 'restricted', allow: [entry(NEW)] },
        ''
      ]
    ])
  })

  it('keeps the other allow entries as they are', async () => {
    const other = { type: 'm.other_type', room_id: '!x:twake.app' }
    const third = entry('!third:twake.app')
    const { send, rooms } = setup(
      parents,
      undefined,
      spaces,
      restricted([entry(OLD), other, third])
    )

    await rooms.saveRoomSpace(ROOM_ID, NEW)

    const writes = rulesWrites(send)
    expect(writes).toHaveLength(1)
    const allow = (writes[0]?.[2] as { allow: object[] }).allow
    expect(allow).toHaveLength(3)
    expect(allow).toEqual(expect.arrayContaining([entry(NEW), other, third]))
  })

  it('does not duplicate the target space when the rule already names it', async () => {
    const { send, rooms } = setup(
      parents,
      undefined,
      spaces,
      restricted([entry(OLD), entry(NEW)])
    )

    await rooms.saveRoomSpace(ROOM_ID, NEW)

    expect(rulesWrites(send)).toEqual([
      [
        ROOM_ID,
        'm.room.join_rules',
        { join_rule: 'restricted', allow: [entry(NEW)] },
        ''
      ]
    ])
  })

  it('retargets the entry of a former space the client does not know (declared by m.space.parent alone)', async () => {
    const { send, rooms } = setup(
      parents,
      undefined,
      {},
      restricted([entry(OLD)])
    )

    await rooms.saveRoomSpace(ROOM_ID, NEW)

    expect(rulesWrites(send)).toEqual([
      [
        ROOM_ID,
        'm.room.join_rules',
        { join_rule: 'restricted', allow: [entry(NEW)] },
        ''
      ]
    ])
  })

  it('makes a restricted room invite-only when it leaves its space', async () => {
    const { send, rooms } = setup(
      parents,
      undefined,
      spaces,
      restricted([entry(OLD)])
    )

    await rooms.saveRoomSpace(ROOM_ID, null)

    expect(rulesWrites(send)).toEqual([
      [ROOM_ID, 'm.room.join_rules', { join_rule: 'invite' }, '']
    ])
  })

  it('makes a knock_restricted room knock-only when it leaves its space', async () => {
    const { send, rooms } = setup(
      parents,
      undefined,
      spaces,
      restricted([entry(OLD)], 'knock_restricted')
    )

    await rooms.saveRoomSpace(ROOM_ID, null)

    expect(rulesWrites(send)).toEqual([
      [ROOM_ID, 'm.room.join_rules', { join_rule: 'knock' }, '']
    ])
  })

  it('keeps the rule restricted to the entries that are left when the room leaves its space', async () => {
    const third = entry('!third:twake.app')
    const { send, rooms } = setup(
      parents,
      undefined,
      spaces,
      restricted([entry(OLD), third])
    )

    await rooms.saveRoomSpace(ROOM_ID, null)

    expect(rulesWrites(send)).toEqual([
      [
        ROOM_ID,
        'm.room.join_rules',
        { join_rule: 'restricted', allow: [third] },
        ''
      ]
    ])
  })

  it.each(['invite', 'public', 'knock'])(
    'leaves a %s room alone',
    async join_rule => {
      const { send, rooms } = setup(parents, undefined, spaces, {
        content: { join_rule }
      })

      await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
        ok: true
      })

      expect(rulesWrites(send)).toEqual([])
    }
  )

  it('moves the room and writes no rule when the user may not send m.room.join_rules', async () => {
    const { send, rooms } = setup(parents, undefined, spaces, {
      ...restricted([entry(OLD)]),
      mayEdit: false
    })

    await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
      ok: true
    })

    expect(rulesWrites(send)).toEqual([])
    expect(send.mock.calls).toContainEqual([ROOM_ID, 'm.space.parent', {}, OLD])
  })

  it('writes no rule when no entry names a former space: a retry after the move sends nothing', async () => {
    const { send, rooms } = setup(
      { [NEW]: { via: ['twake.app'], canonical: true } },
      undefined,
      { [NEW]: { lists: true } },
      restricted([entry(NEW)])
    )

    await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
      ok: true
    })

    expect(send).not.toHaveBeenCalled()
  })

  it('writes no rule for a leftover link when the rule already names the target', async () => {
    const { send, rooms } = setup(
      { [NEW]: { via: ['twake.app'], canonical: true } },
      undefined,
      { [NEW]: { lists: true }, [OLD]: { lists: true } },
      restricted([entry(NEW)])
    )

    await rooms.saveRoomSpace(ROOM_ID, NEW)

    expect(rulesWrites(send)).toEqual([])
    expect(send.mock.calls).toContainEqual([OLD, 'm.space.child', {}, ROOM_ID])
  })

  it('writes the missing links, then the rule, then removes the former links', async () => {
    const { send, rooms } = setup(
      parents,
      undefined,
      spaces,
      restricted([entry(OLD)])
    )

    await rooms.saveRoomSpace(ROOM_ID, NEW)

    expect(send.mock.calls.map(call => [call[0], call[1], call[3]])).toEqual([
      [NEW, 'm.space.child', ROOM_ID],
      [ROOM_ID, 'm.space.parent', NEW],
      [ROOM_ID, 'm.room.join_rules', ''],
      [OLD, 'm.space.child', ROOM_ID],
      [ROOM_ID, 'm.space.parent', OLD]
    ])
  })

  it('answers forbidden and keeps the former links when the rule write is refused', async () => {
    const { send, rooms } = setup(
      parents,
      type => type === 'm.room.join_rules',
      spaces,
      restricted([entry(OLD)])
    )

    await expect(rooms.saveRoomSpace(ROOM_ID, NEW)).resolves.toEqual({
      ok: false,
      error: 'forbidden'
    })

    expect(send.mock.calls.map(call => call[1])).toEqual([
      'm.space.child',
      'm.space.parent',
      'm.room.join_rules'
    ])
  })
})
