import { MatrixError, createClient, type MatrixClient } from 'matrix-js-sdk'

import { MatrixRoomManagement } from './MatrixRoomManagement'

const PAGE_TYPE = 'app.twake.chat.page'

const clientWith = (): MatrixClient =>
  createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: '@me:twake.app'
  })

/** A room of the public directory, as the homeserver lists it. */
const listed = (
  id: string,
  extra: Record<string, unknown> = {}
): Record<string, unknown> => ({
  room_id: `!${id}:twake.app`,
  num_joined_members: 3,
  world_readable: false,
  guest_can_join: false,
  ...extra
})

const withDirectory = (
  client: MatrixClient,
  ...pages: { chunk: unknown[]; next_batch?: string }[]
): jest.SpyInstance => {
  const spy = jest.spyOn(client, 'publicRooms')
  for (const page of pages) spy.mockResolvedValueOnce(page as never)
  return spy
}

const failure = (status: number): MatrixError =>
  new MatrixError({ errcode: 'M_UNKNOWN' }, status)

describe('fetchPublicRooms', () => {
  it('describes each room: name, alias, topic, size, access and kind', async () => {
    const client = clientWith()
    withDirectory(client, {
      chunk: [
        listed('a', {
          name: 'Design',
          canonical_alias: '#design:twake.app',
          topic: 'Pixels'
        }),
        listed('b', {
          canonical_alias: '#knock:twake.app',
          join_rule: 'knock'
        }),
        listed('c', { room_type: 'm.space' }),
        listed('d', { room_type: PAGE_TYPE })
      ]
    })

    await expect(
      new MatrixRoomManagement(client).fetchPublicRooms('')
    ).resolves.toEqual([
      {
        roomId: '!a:twake.app',
        alias: '#design:twake.app',
        name: 'Design',
        topic: 'Pixels',
        memberCount: 3,
        access: 'open',
        kind: 'channel'
      },
      {
        roomId: '!b:twake.app',
        alias: '#knock:twake.app',
        name: '#knock:twake.app',
        topic: null,
        memberCount: 3,
        access: 'approval',
        kind: 'channel'
      },
      {
        roomId: '!c:twake.app',
        alias: null,
        name: '!c:twake.app',
        topic: null,
        memberCount: 3,
        access: 'open',
        kind: 'space'
      },
      expect.objectContaining({ roomId: '!d:twake.app', kind: 'broadcast' })
    ])
  })

  it('searches the directory of the own server alone (D42)', async () => {
    const client = clientWith()
    const spy = withDirectory(client, { chunk: [] })

    await new MatrixRoomManagement(client).fetchPublicRooms('design')

    expect(spy).toHaveBeenCalledWith({
      limit: 20,
      filter: { generic_search_term: 'design' }
    })
  })

  it('lists nothing when the directory cannot be read', async () => {
    const client = clientWith()
    jest.spyOn(client, 'publicRooms').mockRejectedValue(failure(500))

    await expect(
      new MatrixRoomManagement(client).fetchPublicRooms('')
    ).resolves.toEqual([])
  })
})

describe('fetchPublicPages', () => {
  it('keeps the Broadcasts of the directory, with their picture', async () => {
    const client = clientWith()
    const spy = withDirectory(client, {
      chunk: [
        listed('page', { room_type: PAGE_TYPE, avatar_url: 'mxc://x/y' }),
        listed('bare', { room_type: PAGE_TYPE }),
        listed('chat')
      ]
    })

    const pages = await new MatrixRoomManagement(client).fetchPublicPages('fig')

    expect(pages).toEqual([
      expect.objectContaining({
        roomId: '!page:twake.app',
        kind: 'broadcast',
        avatarUrl: 'mxc://x/y'
      }),
      expect.objectContaining({ roomId: '!bare:twake.app', avatarUrl: null })
    ])
    expect(spy).toHaveBeenCalledWith({
      limit: 20,
      filter: { generic_search_term: 'fig', room_types: [PAGE_TYPE] }
    })
  })

  it('lists nothing when the directory cannot be read', async () => {
    const client = clientWith()
    jest.spyOn(client, 'publicRooms').mockRejectedValue(failure(500))

    await expect(
      new MatrixRoomManagement(client).fetchPublicPages('')
    ).resolves.toEqual([])
  })
})

describe('fetchAllPublicRooms', () => {
  const rooms = (from: number, count: number): unknown[] =>
    Array.from({ length: count }, (_, i) => listed(`r${String(from + i)}`))

  it('reads the pages of the directory one after the other', async () => {
    const client = clientWith()
    const spy = withDirectory(
      client,
      { chunk: rooms(0, 2), next_batch: 'p2' },
      { chunk: rooms(2, 1) }
    )

    const all = await new MatrixRoomManagement(client).fetchAllPublicRooms()

    expect(all.map(room => room.roomId)).toEqual([
      '!r0:twake.app',
      '!r1:twake.app',
      '!r2:twake.app'
    ])
    expect(spy).toHaveBeenNthCalledWith(1, { limit: 100 })
    expect(spy).toHaveBeenNthCalledWith(2, { limit: 100, since: 'p2' })
  })

  it('stops at a thousand rooms', async () => {
    const client = clientWith()
    const spy = jest
      .spyOn(client, 'publicRooms')
      .mockImplementation(() =>
        Promise.resolve({ chunk: rooms(0, 600), next_batch: 'more' } as never)
      )

    const all = await new MatrixRoomManagement(client).fetchAllPublicRooms()

    expect(all).toHaveLength(1000)
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('does not ask for more once a thousand rooms are read', async () => {
    const client = clientWith()
    const spy = jest
      .spyOn(client, 'publicRooms')
      .mockImplementation(() =>
        Promise.resolve({ chunk: rooms(0, 500), next_batch: 'more' } as never)
      )

    await new MatrixRoomManagement(client).fetchAllPublicRooms()

    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('shows the pages read so far when a later one fails', async () => {
    const client = clientWith()
    jest
      .spyOn(client, 'publicRooms')
      .mockResolvedValueOnce({ chunk: rooms(0, 2), next_batch: 'p2' } as never)
      .mockRejectedValueOnce(failure(500))

    await expect(
      new MatrixRoomManagement(client).fetchAllPublicRooms()
    ).resolves.toHaveLength(2)
  })

  it('shows an empty directory as empty', async () => {
    const client = clientWith()
    jest.spyOn(client, 'publicRooms').mockRejectedValue(failure(500))

    await expect(
      new MatrixRoomManagement(client).fetchAllPublicRooms()
    ).resolves.toEqual([])
  })
})

describe('fetchRoomPreview', () => {
  const summary = {
    room_id: '!r:other.org',
    num_joined_members: 7,
    name: 'Open',
    membership: 'join'
  }

  it('describes a room the user is not in through the servers of the link', async () => {
    const client = clientWith()
    jest.spyOn(client, 'getDomain').mockReturnValue('twake.app')
    const spy = jest
      .spyOn(client, 'getRoomSummary')
      .mockResolvedValue({ ...summary, membership: 'leave' } as never)

    const preview = await new MatrixRoomManagement(client).fetchRoomPreview(
      '#open:other.org',
      ['hop.org']
    )

    expect(preview).toMatchObject({
      roomId: '!r:other.org',
      name: 'Open',
      memberCount: 7,
      isJoined: false
    })
    expect(spy).toHaveBeenCalledWith('#open:other.org', [
      'hop.org',
      'other.org',
      'twake.app'
    ])
  })

  it('carries the picture of the room, null without one', async () => {
    const client = clientWith()
    const spy = jest.spyOn(client, 'getRoomSummary')
    spy.mockResolvedValue({
      ...summary,
      avatar_url: 'mxc://other.org/club'
    } as never)

    await expect(
      new MatrixRoomManagement(client).fetchRoomPreview('!r:other.org', [])
    ).resolves.toMatchObject({ avatarUrl: 'mxc://other.org/club' })

    spy.mockResolvedValue(summary as never)
    await expect(
      new MatrixRoomManagement(client).fetchRoomPreview('!r:other.org', [])
    ).resolves.toMatchObject({ avatarUrl: null })
  })

  it('tells a room the user is in', async () => {
    const client = clientWith()
    jest.spyOn(client, 'getRoomSummary').mockResolvedValue(summary as never)

    await expect(
      new MatrixRoomManagement(client).fetchRoomPreview('!r:other.org', [])
    ).resolves.toMatchObject({ isJoined: true })
  })

  // Asked to join (knock): still asked after a reload, not offered again
  it('tells a room the user asked to join', async () => {
    const client = clientWith()
    jest
      .spyOn(client, 'getRoomSummary')
      .mockResolvedValue({ ...summary, membership: 'knock' } as never)

    await expect(
      new MatrixRoomManagement(client).fetchRoomPreview('!r:other.org', [])
    ).resolves.toMatchObject({ isJoined: false, hasAsked: true })
  })

  it('does not tell a room the user left as asked', async () => {
    const client = clientWith()
    jest
      .spyOn(client, 'getRoomSummary')
      .mockResolvedValue({ ...summary, membership: 'leave' } as never)

    const preview = await new MatrixRoomManagement(client).fetchRoomPreview(
      '!r:other.org',
      []
    )

    expect(preview?.hasAsked).toBeUndefined()
  })

  it.each([403, 404])(
    'gives no preview of a room the homeserver answers %s for',
    async status => {
      const client = clientWith()
      jest.spyOn(client, 'getRoomSummary').mockRejectedValue(failure(status))

      await expect(
        new MatrixRoomManagement(client).fetchRoomPreview('!r:other.org', [])
      ).resolves.toBeNull()
    }
  )

  it('lets another failure through, to tell it from a private room', async () => {
    const client = clientWith()
    jest.spyOn(client, 'getRoomSummary').mockRejectedValue(failure(500))

    await expect(
      new MatrixRoomManagement(client).fetchRoomPreview('!r:other.org', [])
    ).rejects.toBeInstanceOf(MatrixError)
  })

  it('lets an error without status through', async () => {
    const client = clientWith()
    jest
      .spyOn(client, 'getRoomSummary')
      .mockRejectedValue(new MatrixError({ errcode: 'M_UNKNOWN' }))

    await expect(
      new MatrixRoomManagement(client).fetchRoomPreview('!r:other.org', [])
    ).rejects.toBeInstanceOf(MatrixError)
  })

  it('lets a failure that is no answer of the server through', async () => {
    const client = clientWith()
    jest.spyOn(client, 'getRoomSummary').mockRejectedValue(new Error('offline'))

    await expect(
      new MatrixRoomManagement(client).fetchRoomPreview('!r:other.org', [])
    ).rejects.toThrow('offline')
  })
})

describe('fetchSpaceChildren', () => {
  const entry = (
    id: string,
    extra: Record<string, unknown> = {}
  ): Record<string, unknown> => ({
    room_id: `!${id}:twake.app`,
    num_joined_members: 2,
    children_state: [],
    ...extra
  })

  it('describes the channels of a space, not the space itself', async () => {
    const client = clientWith()
    jest.spyOn(client, 'getRoom').mockImplementation(
      id =>
        ({
          getMyMembership: () => (id === '!in:twake.app' ? 'join' : 'leave')
        }) as never
    )
    const spy = jest.spyOn(client, 'getRoomHierarchy').mockResolvedValue({
      rooms: [
        entry('space', {
          room_type: 'm.space',
          children_state: [
            { state_key: '!in:twake.app', origin_server_ts: 1, content: {} },
            { state_key: '!sub:twake.app', origin_server_ts: 2, content: {} },
            { state_key: '!priv:twake.app', origin_server_ts: 3, content: {} }
          ]
        }),
        entry('in', {
          name: 'General',
          topic: 'Hello',
          avatar_url: 'mxc://x/g',
          join_rule: 'restricted'
        }),
        entry('sub', { room_type: 'm.space', join_rule: 'public' }),
        entry('priv', { join_rule: 'invite' })
      ]
    } as never)

    const children = await new MatrixRoomManagement(client).fetchSpaceChildren(
      '!space:twake.app'
    )

    expect(spy).toHaveBeenCalledWith('!space:twake.app', 100, 1)
    expect(children).toEqual([
      {
        roomId: '!in:twake.app',
        name: 'General',
        topic: 'Hello',
        avatarUrl: 'mxc://x/g',
        memberCount: 2,
        isSpace: false,
        isJoined: true,
        isJoinable: true
      },
      {
        roomId: '!sub:twake.app',
        name: '!sub:twake.app',
        topic: null,
        avatarUrl: null,
        memberCount: 2,
        isSpace: true,
        isJoined: false,
        isJoinable: true
      },
      expect.objectContaining({
        roomId: '!priv:twake.app',
        isJoined: false,
        isJoinable: false
      })
    ])
  })

  it('counts a channel the client has not synced as not joined', async () => {
    const client = clientWith()
    jest.spyOn(client, 'getRoomHierarchy').mockResolvedValue({
      rooms: [
        entry('space', {
          children_state: [
            { state_key: '!new:twake.app', origin_server_ts: 1, content: {} }
          ]
        }),
        entry('new')
      ]
    } as never)

    const children = await new MatrixRoomManagement(client).fetchSpaceChildren(
      '!space:twake.app'
    )

    expect(children).toEqual([
      expect.objectContaining({ roomId: '!new:twake.app', isJoined: false })
    ])
  })

  it('lists no channel when the hierarchy cannot be read', async () => {
    const client = clientWith()
    jest.spyOn(client, 'getRoomHierarchy').mockRejectedValue(failure(403))

    await expect(
      new MatrixRoomManagement(client).fetchSpaceChildren('!space:twake.app')
    ).resolves.toEqual([])
  })
})
