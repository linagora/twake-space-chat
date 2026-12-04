import {
  EventType,
  MatrixError,
  createClient,
  type MatrixClient
} from 'matrix-js-sdk'

import { MatrixRoomManagement } from './MatrixRoomManagement'
import { makeStateRoom, ME, ROOM_ID } from './testing'

function fakeClient(
  joinRule: string | null,
  listed: 'public' | 'private'
): {
  directory: jest.SpyInstance
  rooms: MatrixRoomManagement
} {
  const client: MatrixClient = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  jest
    .spyOn(client, 'getRoom')
    .mockReturnValue(
      joinRule === null
        ? null
        : makeStateRoom([
            { type: EventType.RoomJoinRules, content: { join_rule: joinRule } }
          ])
    )
  const directory = jest
    .spyOn(client, 'getRoomDirectoryVisibility')
    .mockResolvedValue({ visibility: listed } as never)
  return { directory, rooms: new MatrixRoomManagement(client) }
}

afterEach(() => jest.restoreAllMocks())

describe('fetchRoomAccess', () => {
  it.each([
    ['invite', 'invite'],
    ['knock', 'knock'],
    ['public', 'public'],
    ['private', 'invite'],
    ['restricted', 'other'],
    ['knock_restricted', 'other']
  ])('reads the join rule %s as %s', async (rule, choice) => {
    const { rooms } = fakeClient(rule, 'private')

    await expect(rooms.fetchRoomAccess(ROOM_ID)).resolves.toEqual({
      joinRule: choice,
      isListed: false
    })
  })

  it('reads a room the client does not know as another rule: nothing is claimed about it', async () => {
    const { rooms } = fakeClient(null, 'private')

    await expect(rooms.fetchRoomAccess(ROOM_ID)).resolves.toMatchObject({
      joinRule: 'other'
    })
  })

  it('reads a room with no join rule as invite only, the default of the spec', async () => {
    const client: MatrixClient = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: ME
    })
    jest.spyOn(client, 'getRoom').mockReturnValue(makeStateRoom([]))
    jest
      .spyOn(client, 'getRoomDirectoryVisibility')
      .mockResolvedValue({ visibility: 'private' } as never)

    await expect(
      new MatrixRoomManagement(client).fetchRoomAccess(ROOM_ID)
    ).resolves.toMatchObject({ joinRule: 'invite' })
  })

  it('tells a room of the directory as listed', async () => {
    const { rooms, directory } = fakeClient('public', 'public')

    await expect(rooms.fetchRoomAccess(ROOM_ID)).resolves.toEqual({
      joinRule: 'public',
      isListed: true
    })
    expect(directory).toHaveBeenCalledWith(ROOM_ID)
  })

  it('counts a directory that cannot be read as not listing the room', async () => {
    const { rooms, directory } = fakeClient('public', 'public')
    directory.mockRejectedValue(new Error('offline'))

    await expect(rooms.fetchRoomAccess(ROOM_ID)).resolves.toEqual({
      joinRule: 'public',
      isListed: false
    })
  })
})

describe('saveRoomAccess, a listing the server refuses', () => {
  const refused = (): MatrixError =>
    new MatrixError(
      { errcode: 'M_FORBIDDEN', error: 'Not allowed to publish room' },
      403
    )

  function setup(): {
    send: jest.SpyInstance
    publish: jest.SpyInstance
    rooms: MatrixRoomManagement
  } {
    const client = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: ME
    })
    const send = jest
      .spyOn(client, 'sendStateEvent')
      .mockResolvedValue({ event_id: '$e' })
    const publish = jest
      .spyOn(client, 'setRoomDirectoryVisibility')
      .mockRejectedValue(refused())
    return { send, publish, rooms: new MatrixRoomManagement(client) }
  }

  it('is told apart from a missing right: the server does not list rooms', async () => {
    const { rooms } = setup()

    await expect(
      rooms.saveRoomAccess(ROOM_ID, { isListed: true })
    ).resolves.toEqual({ ok: false, error: 'listing_refused' })
  })

  it('still saves the join rule asked in the same change', async () => {
    const { rooms, send } = setup()

    const result = await rooms.saveRoomAccess(ROOM_ID, {
      joinRule: 'public',
      isListed: true
    })

    expect(result).toEqual({ ok: false, error: 'listing_refused' })
    expect(send).toHaveBeenCalledWith(
      ROOM_ID,
      EventType.RoomJoinRules,
      { join_rule: 'public' },
      ''
    )
  })

  it('keeps a refused join rule a plain refusal', async () => {
    const { rooms, send } = setup()
    send.mockRejectedValue(
      new MatrixError({ errcode: 'M_FORBIDDEN', error: 'No' }, 403)
    )

    await expect(
      rooms.saveRoomAccess(ROOM_ID, { joinRule: 'knock' })
    ).resolves.toEqual({ ok: false, error: 'forbidden' })
  })
})
