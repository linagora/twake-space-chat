import { type ICreateRoomOpts, MatrixError, createClient } from 'matrix-js-sdk'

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
  } = {}
): {
  client: ReturnType<typeof createClient>
  createRoom: jest.SpyInstance
  setAccountData: jest.SpyInstance
  getRoom: jest.SpyInstance
  getStateEvent: jest.SpyInstance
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
  const getRoom = jest.spyOn(client, 'getRoom').mockReturnValue(null)
  const createRoom = jest
    .spyOn(client, 'createRoom')
    .mockResolvedValue({ room_id: '!notes:twake.app' })
  const setAccountData = jest
    .spyOn(client, 'setAccountData')
    .mockResolvedValue({})
  return { client, createRoom, setAccountData, getRoom, getStateEvent }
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
