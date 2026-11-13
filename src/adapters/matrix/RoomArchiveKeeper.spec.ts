import {
  EventType,
  MatrixError,
  MatrixEvent,
  RoomEvent,
  createClient,
  type MatrixClient,
  type Room
} from 'matrix-js-sdk'

import { ARCHIVE_TYPE } from '@/domain/extensions'

import { MatrixRoomManagement } from './MatrixRoomManagement'
import { makeStateRoom, ME, ROOM_ID, type StateSpec } from './testing'

const BANNER = '@boss:twake.app'
const NOW = 1_700_000_000_000

const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve))

interface Fake {
  client: MatrixClient
  saved: jest.SpyInstance
  keeper: MatrixRoomManagement
}

/** A client whose account data holds `archive` and `direct`, saved on a spy. */
function fakeClient(
  room: Room | null,
  accountData: Record<string, unknown> = {}
): Fake {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  jest.spyOn(client, 'getRoom').mockReturnValue(room)
  jest
    .spyOn(client, 'getAccountData')
    .mockImplementation(type =>
      type in accountData
        ? new MatrixEvent({ type, content: accountData[type] as object })
        : undefined
    )
  const saved = jest.spyOn(client, 'setAccountData').mockResolvedValue({})
  return { client, saved, keeper: new MatrixRoomManagement(client) }
}

const named = (name: string): StateSpec[] => [
  { type: EventType.RoomName, content: { name } }
]
const member = (id: string, content: object): StateSpec => ({
  type: EventType.RoomMember,
  stateKey: id,
  content,
  sender: id
})

beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW)
})
afterEach(() => jest.restoreAllMocks())

describe('saveLeave', () => {
  it('keeps the room it leaves, with its name and the time', async () => {
    const { client, saved, keeper } = fakeClient(makeStateRoom(named('Design')))
    const leave = jest.spyOn(client, 'leave').mockResolvedValue({})

    await expect(keeper.saveLeave(ROOM_ID)).resolves.toEqual({ ok: true })

    expect(leave).toHaveBeenCalledWith(ROOM_ID)
    expect(saved).toHaveBeenCalledWith(ARCHIVE_TYPE, {
      rooms: [
        {
          roomId: ROOM_ID,
          name: 'Design',
          isDirect: false,
          leftAt: NOW,
          avatarUrl: null
        }
      ]
    })
  })

  it('keeps a direct room as such, its picture too', async () => {
    const room = makeStateRoom([
      ...named('Alice'),
      { type: EventType.RoomAvatar, content: { url: 'mxc://x/a' } }
    ])
    const { client, saved, keeper } = fakeClient(room, {
      [EventType.Direct]: { '@alice:twake.app': [ROOM_ID] }
    })
    jest.spyOn(client, 'leave').mockResolvedValue({})

    await keeper.saveLeave(ROOM_ID)

    expect(saved).toHaveBeenCalledWith(ARCHIVE_TYPE, {
      rooms: [
        expect.objectContaining({ isDirect: true, avatarUrl: 'mxc://x/a' })
      ]
    })
  })

  it('puts the room before the ones kept already', async () => {
    const older = {
      roomId: '!old:twake.app',
      name: 'Old',
      isDirect: false,
      leftAt: 1
    }
    const { client, saved, keeper } = fakeClient(makeStateRoom(named('New')), {
      [ARCHIVE_TYPE]: { rooms: [older] }
    })
    jest.spyOn(client, 'leave').mockResolvedValue({})

    await keeper.saveLeave(ROOM_ID)

    expect(saved).toHaveBeenCalledWith(ARCHIVE_TYPE, {
      rooms: [expect.objectContaining({ roomId: ROOM_ID }), older]
    })
  })

  it('keeps nothing when the room is not left', async () => {
    const { client, saved, keeper } = fakeClient(makeStateRoom(named('Design')))
    jest
      .spyOn(client, 'leave')
      .mockRejectedValue(new MatrixError({ errcode: 'M_FORBIDDEN' }, 403))

    await expect(keeper.saveLeave(ROOM_ID)).resolves.toEqual({
      ok: false,
      error: 'forbidden'
    })
    expect(saved).not.toHaveBeenCalled()
  })

  it('leaves a room the client does not know, with nothing to keep', async () => {
    const { client, saved, keeper } = fakeClient(null)
    jest.spyOn(client, 'leave').mockResolvedValue({})

    await expect(keeper.saveLeave(ROOM_ID)).resolves.toEqual({ ok: true })
    expect(saved).not.toHaveBeenCalled()
  })

  it('still leaves when the archive cannot be written', async () => {
    const { client, saved, keeper } = fakeClient(makeStateRoom(named('Design')))
    jest.spyOn(client, 'leave').mockResolvedValue({})
    saved.mockRejectedValue(new Error('offline'))

    await expect(keeper.saveLeave(ROOM_ID)).resolves.toEqual({ ok: true })
  })
})

describe('the archive of a room the user was removed from', () => {
  const removed = async (
    room: Room,
    membership: string
  ): Promise<jest.SpyInstance> => {
    const { client, saved } = fakeClient(room)
    client.emit(RoomEvent.MyMembership, room, membership, 'join')
    await flush()
    return saved
  }

  it('is kept when the user is kicked, with no ban', async () => {
    const saved = await removed(makeStateRoom(named('Design')), 'leave')

    const [, written] = saved.mock.calls[0] as [
      string,
      { rooms: Record<string, unknown>[] }
    ]
    expect(written.rooms).toHaveLength(1)
    expect(written.rooms[0]).not.toHaveProperty('ban')
  })

  it('says who banned the user and why', async () => {
    const room = makeStateRoom([
      ...named('Design'),
      member(BANNER, { membership: 'join', displayname: 'The Boss' }),
      {
        ...member(ME, { membership: 'ban', reason: 'spam' }),
        sender: BANNER
      }
    ])

    const saved = await removed(room, 'ban')

    expect(saved).toHaveBeenCalledWith(ARCHIVE_TYPE, {
      rooms: [
        expect.objectContaining({ ban: { by: 'The Boss', reason: 'spam' } })
      ]
    })
  })

  it('names the banner by id when they have no name, and no empty reason', async () => {
    const room = makeStateRoom([
      ...named('Design'),
      { ...member(ME, { membership: 'ban', reason: '' }), sender: BANNER }
    ])

    const saved = await removed(room, 'ban')

    expect(saved).toHaveBeenCalledWith(ARCHIVE_TYPE, {
      rooms: [expect.objectContaining({ ban: { by: BANNER, reason: null } })]
    })
  })

  it('knows no one when the membership says no ban', async () => {
    const room = makeStateRoom([
      ...named('Design'),
      member(ME, { membership: 'join' })
    ])

    const saved = await removed(room, 'ban')

    expect(saved).toHaveBeenCalledWith(ARCHIVE_TYPE, {
      rooms: [expect.objectContaining({ ban: { by: null, reason: null } })]
    })
  })

  it('ignores a room the user was not in', async () => {
    const room = makeStateRoom(named('Design'))
    const { client, saved } = fakeClient(room)

    client.emit(RoomEvent.MyMembership, room, 'leave', 'invite')
    client.emit(RoomEvent.MyMembership, room, 'join', 'leave')
    await flush()

    expect(saved).not.toHaveBeenCalled()
  })
})
