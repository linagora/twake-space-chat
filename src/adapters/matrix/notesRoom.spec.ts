import {
  type ICreateRoomOpts,
  MatrixError,
  MatrixEvent,
  Room,
  EventTimeline,
  createClient
} from 'matrix-js-sdk'

import { saveNotesRoom } from './notesRoom'
import { ME } from './testing'

/*
 * Need: « My notes (you) » is one encrypted room, alone, made once and found
 * again on every device through the account data `app.twake.chat.notes_room`
 * (`{ room_id }`). The room may be out of the sliding sync window, so it is
 * checked on the server (`m.room.create`), never in the rooms the client holds.
 */

const NOTES_TYPE = 'app.twake.chat.notes'
const ACCOUNT_DATA = 'app.twake.chat.notes_room'
const OPTIONS = { name: 'My notes', avatarUrl: 'mxc://twake.app/me' }

function setup(
  options: {
    pointer?: unknown
    create?: { type?: string } | 'forbidden' | 'gone' | 'broken'
    /** `membership` of the user in the pointed room, as the server shows it */
    membership?: string
    /** the rooms the client holds, as `client.getRooms()` answers */
    rooms?: (client: ReturnType<typeof createClient>) => Room[]
  } = {}
): {
  client: ReturnType<typeof createClient>
  createRoom: jest.SpyInstance
  setAccountData: jest.SpyInstance
  getRoom: jest.SpyInstance
  getStateEvent: jest.SpyInstance
  leave: jest.SpyInstance
} {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  jest
    .spyOn(client, 'getAccountData')
    .mockImplementation(((type: string) =>
      type === ACCOUNT_DATA &&
      options.pointer !== null &&
      options.pointer !== undefined
        ? { getContent: () => ({ room_id: options.pointer }) }
        : undefined) as never)
  const getStateEvent = jest
    .spyOn(client, 'getStateEvent')
    .mockImplementation(((_roomId: string, type: string) => {
      if (type === 'm.room.member')
        return Promise.resolve({ membership: options.membership ?? 'join' })
      if (options.create === 'forbidden')
        return Promise.reject(
          new MatrixError({ errcode: 'M_FORBIDDEN', error: 'not in room' }, 403)
        )
      if (options.create === 'gone')
        return Promise.reject(
          new MatrixError({ errcode: 'M_NOT_FOUND', error: 'no room' }, 404)
        )
      if (options.create === 'broken')
        return Promise.reject(new Error('network down'))
      return Promise.resolve(options.create ?? {})
    }) as never)
  jest
    .spyOn(client, 'getRooms')
    .mockImplementation(() => options.rooms?.(client) ?? [])
  const leave = jest.spyOn(client, 'leave').mockResolvedValue({})
  const getRoom = jest.spyOn(client, 'getRoom').mockReturnValue(null)
  const createRoom = jest
    .spyOn(client, 'createRoom')
    .mockResolvedValue({ room_id: '!notes:twake.app' })
  const setAccountData = jest
    .spyOn(client, 'setAccountData')
    .mockResolvedValue({})
  return { client, createRoom, setAccountData, getRoom, getStateEvent, leave }
}

afterEach(() => jest.restoreAllMocks())

function sentOptions(createRoom: jest.SpyInstance): ICreateRoomOpts {
  const sent = (createRoom.mock.calls as ICreateRoomOpts[][])[0]?.[0]
  if (!sent) throw new Error('createRoom was never called')
  return sent
}

describe('saveNotesRoom, the room is still there', () => {
  it('gives the room of the account data without making another, though the client does not hold it', async () => {
    const { client, createRoom, setAccountData, getRoom } = setup({
      pointer: '!old:twake.app',
      create: { type: NOTES_TYPE }
    })

    const result = await saveNotesRoom(client, OPTIONS)

    expect(result).toEqual({ ok: true, roomId: '!old:twake.app' })
    expect(createRoom).not.toHaveBeenCalled()
    expect(setAccountData).not.toHaveBeenCalled()
    expect(getRoom).not.toHaveBeenCalled()
  })
})

describe('saveNotesRoom, a room to make', () => {
  async function made(options: Parameters<typeof setup>[0] = {}): Promise<{
    result: Awaited<ReturnType<typeof saveNotesRoom>>
    createRoom: jest.SpyInstance
    setAccountData: jest.SpyInstance
  }> {
    const { client, createRoom, setAccountData } = setup(options)
    return {
      result: await saveNotesRoom(client, OPTIONS),
      createRoom,
      setAccountData
    }
  }

  it('makes it, encrypted, private, alone, typed as notes, named and with the avatar', async () => {
    const { result, createRoom } = await made()

    expect(result).toEqual({ ok: true, roomId: '!notes:twake.app' })
    expect(createRoom).toHaveBeenCalledTimes(1)
    const sent = sentOptions(createRoom)
    expect(sent.preset).toBe('private_chat')
    expect(sent.invite ?? []).toEqual([])
    expect(sent.creation_content).toEqual({ type: NOTES_TYPE })
    expect(sent.name).toBe('My notes')
    expect(sent.initial_state).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'm.room.encryption',
          content: { algorithm: 'm.megolm.v1.aes-sha2' }
        }),
        expect.objectContaining({
          type: 'm.room.avatar',
          content: { url: 'mxc://twake.app/me' }
        })
      ])
    )
  })

  it('writes the account data with the new room', async () => {
    const { setAccountData } = await made()

    expect(setAccountData).toHaveBeenCalledWith(ACCOUNT_DATA, {
      room_id: '!notes:twake.app'
    })
  })

  it('sets no avatar when the user has none', async () => {
    const { client, createRoom } = setup()

    await saveNotesRoom(client, { name: 'My notes', avatarUrl: null })

    const types = (sentOptions(createRoom).initial_state ?? []).map(
      event => event.type
    )
    expect(types).toContain('m.room.encryption')
    expect(types).not.toContain('m.room.avatar')
  })

  it('makes it when no account data names a room', async () => {
    const { createRoom } = await made({ pointer: null })

    expect(createRoom).toHaveBeenCalledTimes(1)
  })

  it('makes a new one when the user left the old one (the server refuses its state)', async () => {
    const { result, createRoom, setAccountData } = await made({
      pointer: '!old:twake.app',
      create: 'forbidden'
    })

    expect(result).toEqual({ ok: true, roomId: '!notes:twake.app' })
    expect(createRoom).toHaveBeenCalledTimes(1)
    expect(setAccountData).toHaveBeenCalledWith(ACCOUNT_DATA, {
      room_id: '!notes:twake.app'
    })
  })

  it('makes a new one when the user left the old one though the server still shows its state', async () => {
    const { result, createRoom, setAccountData } = await made({
      pointer: '!old:twake.app',
      create: { type: NOTES_TYPE },
      membership: 'leave'
    })

    expect(result).toEqual({ ok: true, roomId: '!notes:twake.app' })
    expect(createRoom).toHaveBeenCalledTimes(1)
    expect(setAccountData).toHaveBeenCalledWith(ACCOUNT_DATA, {
      room_id: '!notes:twake.app'
    })
  })

  it('makes a new one when the user was banned from the old one', async () => {
    const { createRoom } = await made({
      pointer: '!old:twake.app',
      create: { type: NOTES_TYPE },
      membership: 'ban'
    })

    expect(createRoom).toHaveBeenCalledTimes(1)
  })

  it('makes a new one when the old room is gone (not found)', async () => {
    const { result, createRoom } = await made({
      pointer: '!old:twake.app',
      create: 'gone'
    })

    expect(result).toEqual({ ok: true, roomId: '!notes:twake.app' })
    expect(createRoom).toHaveBeenCalledTimes(1)
  })

  it.each<[unknown, string]>([
    ['', 'empty'],
    [42, 'not a string']
  ])(
    'makes a new one, asking the server nothing, when the account data room id is %j (%s)',
    async pointer => {
      const { client, createRoom, getStateEvent } = setup({ pointer })

      await saveNotesRoom(client, OPTIONS)

      expect(getStateEvent).not.toHaveBeenCalled()
      expect(createRoom).toHaveBeenCalledTimes(1)
    }
  )

  it('makes a new one when the room named is not a notes room', async () => {
    const { createRoom } = await made({
      pointer: '!other:twake.app',
      create: { type: 'app.twake.chat.voice_room' }
    })

    expect(createRoom).toHaveBeenCalledTimes(1)
  })
})

describe('saveNotesRoom, the server refuses', () => {
  it('fails and makes no room when the check of the old room breaks for another reason', async () => {
    const { client, createRoom, setAccountData } = setup({
      pointer: '!old:twake.app',
      create: 'broken'
    })

    const result = await saveNotesRoom(client, OPTIONS)

    expect(result.ok).toBe(false)
    expect(createRoom).not.toHaveBeenCalled()
    expect(setAccountData).not.toHaveBeenCalled()
  })

  it('fails and makes no room when the server errors on the old room (500 is not gone)', async () => {
    const { client, createRoom, getStateEvent } = setup({
      pointer: '!old:twake.app'
    })
    getStateEvent.mockRejectedValue(
      new MatrixError({ errcode: 'M_UNKNOWN', error: 'boom' }, 500)
    )

    const result = await saveNotesRoom(client, OPTIONS)

    expect(result.ok).toBe(false)
    expect(createRoom).not.toHaveBeenCalled()
  })

  it('fails with the error and writes no account data', async () => {
    const { client, createRoom, setAccountData } = setup()
    createRoom.mockRejectedValue(
      new MatrixError({ errcode: 'M_FORBIDDEN', error: 'no' }, 403)
    )

    const result = await saveNotesRoom(client, OPTIONS)

    expect(result).toEqual({ ok: false, error: 'forbidden' })
    expect(setAccountData).not.toHaveBeenCalled()
  })
})

/** A room the client holds, built as the sync builds it. */
function heldRoom(
  client: ReturnType<typeof createClient>,
  roomId: string,
  options: {
    createdAt?: number
    type?: string
    /** the live timeline starts at the creation of the room */
    reachesCreate?: boolean
    /** event types in the live timeline, after the creation */
    events?: string[]
    membership?: string
  } = {}
): Room {
  const room = new Room(roomId, client, ME)
  const event = (type: string, ts: number, content = {}): MatrixEvent =>
    new MatrixEvent({
      type,
      content,
      room_id: roomId,
      sender: ME,
      event_id: `$${type}${String(ts)}${roomId}`,
      origin_server_ts: ts,
      ...(type === 'm.room.create' ? { state_key: '' } : {})
    })
  const create = event('m.room.create', options.createdAt ?? 1, {
    type: options.type ?? NOTES_TYPE
  })
  room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents([create])
  room.updateMyMembership(options.membership ?? 'join')
  const later = (options.events ?? []).map((type, i) => event(type, 10 + i))
  void room.addLiveEvents(
    options.reachesCreate === false ? later : [create, ...later],
    { addToState: false }
  )
  return room
}

describe('saveNotesRoom, one notes room only', () => {
  it('builds held rooms as the sync does (guards the helper)', () => {
    const client = createClient({ baseUrl: 'https://x.app', userId: ME })
    const room = heldRoom(client, '!r:twake.app', {
      createdAt: 7,
      events: ['m.room.message']
    })
    expect(room.getMyMembership()).toBe('join')
    expect(
      room
        .getLiveTimeline()
        .getState(EventTimeline.FORWARDS)
        ?.getStateEvents('m.room.create', '')
        ?.getTs()
    ).toBe(7)
    expect(
      room
        .getLiveTimeline()
        .getEvents()
        .map(e => e.getType())
    ).toEqual(['m.room.create', 'm.room.message'])
  })

  it('reuses a notes room the client holds when the account data names none, and points it there', async () => {
    const { client, createRoom, setAccountData } = setup({
      rooms: c => [heldRoom(c, '!held:twake.app')]
    })

    const result = await saveNotesRoom(client, OPTIONS)

    expect(result).toEqual({ ok: true, roomId: '!held:twake.app' })
    expect(createRoom).not.toHaveBeenCalled()
    expect(setAccountData).toHaveBeenCalledWith(ACCOUNT_DATA, {
      room_id: '!held:twake.app'
    })
  })

  it('reuses a held notes room when the account data names a room the user left', async () => {
    const { client, createRoom, setAccountData } = setup({
      pointer: '!old:twake.app',
      create: 'forbidden',
      rooms: c => [heldRoom(c, '!held:twake.app')]
    })

    const result = await saveNotesRoom(client, OPTIONS)

    expect(result).toEqual({ ok: true, roomId: '!held:twake.app' })
    expect(createRoom).not.toHaveBeenCalled()
    expect(setAccountData).toHaveBeenCalledWith(ACCOUNT_DATA, {
      room_id: '!held:twake.app'
    })
  })

  it('takes the oldest of several held notes rooms', async () => {
    const { client, setAccountData } = setup({
      rooms: c => [
        heldRoom(c, '!young:twake.app', { createdAt: 500 }),
        heldRoom(c, '!oldest:twake.app', { createdAt: 100 }),
        heldRoom(c, '!middle:twake.app', { createdAt: 300 })
      ]
    })

    const result = await saveNotesRoom(client, OPTIONS)

    expect(result).toEqual({ ok: true, roomId: '!oldest:twake.app' })
    expect(setAccountData).toHaveBeenCalledWith(ACCOUNT_DATA, {
      room_id: '!oldest:twake.app'
    })
  })

  it('skips a held room whose creation is not loaded, and makes a new notes room', async () => {
    const { client, createRoom } = setup({
      rooms: c => {
        const room = new Room('!bare:twake.app', c, ME)
        room.updateMyMembership('join')
        return [room]
      }
    })

    const result = await saveNotesRoom(client, OPTIONS)

    expect(result).toEqual({ ok: true, roomId: '!notes:twake.app' })
    expect(createRoom).toHaveBeenCalledTimes(1)
  })

  it('does not reuse a held room that is no notes room, or that the user left', async () => {
    const { client, createRoom } = setup({
      rooms: c => [
        heldRoom(c, '!voice:twake.app', { type: 'app.twake.chat.voice_room' }),
        heldRoom(c, '!left:twake.app', { membership: 'leave' })
      ]
    })

    const result = await saveNotesRoom(client, OPTIONS)

    expect(result).toEqual({ ok: true, roomId: '!notes:twake.app' })
    expect(createRoom).toHaveBeenCalledTimes(1)
  })

  describe('an empty second notes room', () => {
    function twoRooms(
      second: Parameters<typeof heldRoom>[2],
      first: { pointer?: string } = { pointer: '!a:twake.app' }
    ): ReturnType<typeof setup> {
      return setup({
        pointer: first.pointer,
        create: { type: NOTES_TYPE },
        rooms: c => [
          heldRoom(c, '!a:twake.app', { createdAt: 100 }),
          heldRoom(c, '!b:twake.app', { createdAt: 200, ...second })
        ]
      })
    }

    it('is left, the room of the account data kept', async () => {
      const { client, leave, createRoom } = twoRooms({})

      const result = await saveNotesRoom(client, OPTIONS)

      expect(result).toEqual({ ok: true, roomId: '!a:twake.app' })
      expect(leave).toHaveBeenCalledTimes(1)
      expect(leave).toHaveBeenCalledWith('!b:twake.app')
      expect(createRoom).not.toHaveBeenCalled()
    })

    it('is left even when it holds only other events than messages', async () => {
      const { client, leave } = twoRooms({
        events: ['m.room.member', 'm.reaction']
      })

      await saveNotesRoom(client, OPTIONS)

      expect(leave).toHaveBeenCalledWith('!b:twake.app')
    })

    it.each(['m.room.message', 'm.room.encrypted'])(
      'is kept when it holds a %s',
      async type => {
        const { client, leave } = twoRooms({ events: [type] })

        await saveNotesRoom(client, OPTIONS)

        expect(leave).not.toHaveBeenCalled()
      }
    )

    it('is kept when its loaded timeline does not reach its creation (cannot tell)', async () => {
      const { client, leave } = twoRooms({ reachesCreate: false })

      await saveNotesRoom(client, OPTIONS)

      expect(leave).not.toHaveBeenCalled()
    })

    it('does not fail the open when leaving fails', async () => {
      const { client, leave } = twoRooms({})
      leave.mockRejectedValue(new Error('network down'))

      const result = await saveNotesRoom(client, OPTIONS)

      expect(result).toEqual({ ok: true, roomId: '!a:twake.app' })
    })

    it('is left after a reuse: the oldest is kept, the other empty one left', async () => {
      const { client, leave } = twoRooms({}, { pointer: undefined })

      const result = await saveNotesRoom(client, OPTIONS)

      expect(result).toEqual({ ok: true, roomId: '!a:twake.app' })
      expect(leave).toHaveBeenCalledTimes(1)
      expect(leave).toHaveBeenCalledWith('!b:twake.app')
    })

    it('is kept after a reuse when it holds a message', async () => {
      const { client, leave } = twoRooms(
        { events: ['m.room.message'] },
        { pointer: undefined }
      )

      await saveNotesRoom(client, OPTIONS)

      expect(leave).not.toHaveBeenCalled()
    })
  })
})
