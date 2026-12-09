import { MatrixError, createClient } from 'matrix-js-sdk'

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
    pointer?: string | null
    create?: { type?: string } | 'forbidden'
  } = {}
): {
  client: ReturnType<typeof createClient>
  createRoom: jest.SpyInstance
  setAccountData: jest.SpyInstance
  getRoom: jest.SpyInstance
} {
  const client = createClient({ baseUrl: 'https://matrix.twake.app', userId: ME })
  jest.spyOn(client, 'getAccountData').mockImplementation(((type: string) =>
    type === ACCOUNT_DATA && options.pointer
      ? { getContent: () => ({ room_id: options.pointer }) }
      : undefined) as never)
  jest.spyOn(client, 'getStateEvent').mockImplementation((() =>
    options.create === 'forbidden'
      ? Promise.reject(
          new MatrixError({ errcode: 'M_FORBIDDEN', error: 'not in room' }, 403)
        )
      : Promise.resolve(options.create ?? {})) as never)
  const getRoom = jest.spyOn(client, 'getRoom').mockReturnValue(null)
  const createRoom = jest
    .spyOn(client, 'createRoom')
    .mockResolvedValue({ room_id: '!notes:twake.app' })
  const setAccountData = jest
    .spyOn(client, 'setAccountData')
    .mockResolvedValue({})
  return { client, createRoom, setAccountData, getRoom }
}

afterEach(() => jest.restoreAllMocks())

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
  async function made(
    options: Parameters<typeof setup>[0] = {}
  ): Promise<{
    result: Awaited<ReturnType<typeof saveNotesRoom>>
    createRoom: jest.SpyInstance
    setAccountData: jest.SpyInstance
  }> {
    const { client, createRoom, setAccountData } = setup(options)
    return { result: await saveNotesRoom(client, OPTIONS), createRoom, setAccountData }
  }

  it('makes it, encrypted, private, alone, typed as notes, named and with the avatar', async () => {
    const { result, createRoom } = await made()

    expect(result).toEqual({ ok: true, roomId: '!notes:twake.app' })
    expect(createRoom).toHaveBeenCalledTimes(1)
    const sent = createRoom.mock.calls[0][0]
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

    const types = (createRoom.mock.calls[0][0].initial_state ?? []).map(
      (event: { type: string }) => event.type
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

  it('makes a new one when the room named is not a notes room', async () => {
    const { createRoom } = await made({
      pointer: '!other:twake.app',
      create: { type: 'app.twake.chat.voice_room' }
    })

    expect(createRoom).toHaveBeenCalledTimes(1)
  })
})

describe('saveNotesRoom, the server refuses', () => {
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
