import {
  createClient,
  EventType,
  type IEvent,
  type MatrixClient,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'
import { SlidingSync } from 'matrix-js-sdk/lib/sliding-sync'

import { MatrixChatRepository } from './MatrixChatRepository'

const ROOM_ID = '!room:twake.app'
const EVENT_ID = '$video'

const video = (type: string = EventType.RoomMessage): IEvent => ({
  event_id: EVENT_ID,
  room_id: ROOM_ID,
  sender: '@bob:twake.app',
  type,
  origin_server_ts: 1,
  content: {
    msgtype: 'm.video',
    body: 'clip.mov',
    url: 'mxc://twake.app/clip',
    info: { mimetype: 'video/quicktime' }
  },
  unsigned: {}
})

interface Setup {
  repository: MatrixChatRepository
  room: Room
  fetchRoomEvent: jest.Mock
  media: jest.SpyInstance
}

function setup(server: IEvent | 'gone'): Setup {
  const client: MatrixClient = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: '@alice:twake.app',
    accessToken: 'tok'
  })
  const fetchRoomEvent = jest.fn(() =>
    server === 'gone'
      ? Promise.reject(new Error('M_NOT_FOUND'))
      : Promise.resolve(server)
  )
  Object.assign(client, {
    fetchRoomEvent,
    decryptEventIfNeeded: () => Promise.resolve()
  })
  const room = new Room(ROOM_ID, client, '@alice:twake.app')
  client.store.storeRoom(room)
  const media = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(() =>
      Promise.resolve(new Response(new Uint8Array([1, 2, 3])))
    )
  return {
    repository: new MatrixChatRepository(
      client,
      new SlidingSync('https://matrix.twake.app', new Map(), {}, client, 30_000)
    ),
    room,
    fetchRoomEvent,
    media
  }
}

afterEach(() => {
  jest.restoreAllMocks()
})

describe('an attachment of a message no longer in the local timeline', () => {
  it('downloads: the event is asked from the server', async () => {
    const { repository, fetchRoomEvent, media } = setup(video())

    const result = await repository.fetchAttachmentContent(ROOM_ID, EVENT_ID)

    expect(fetchRoomEvent).toHaveBeenCalledWith(ROOM_ID, EVENT_ID)
    expect(media).toHaveBeenCalledTimes(1)
    expect(result).toEqual({ ok: true, data: new Uint8Array([1, 2, 3]) })
  })

  it('streams: the event is asked from the server', async () => {
    const { repository, fetchRoomEvent } = setup(video())

    const url = await repository.fetchAttachmentStreamUrl(ROOM_ID, EVENT_ID)

    expect(fetchRoomEvent).toHaveBeenCalledWith(ROOM_ID, EVENT_ID)
    expect(url).toContain('/_matrix/client/v1/media/download/twake.app/clip')
  })

  it('is not found when the server does not give the event either', async () => {
    const { repository } = setup('gone')

    expect(await repository.fetchAttachmentContent(ROOM_ID, EVENT_ID)).toEqual({
      ok: false,
      error: 'not_found'
    })
    expect(
      await repository.fetchAttachmentStreamUrl(ROOM_ID, EVENT_ID)
    ).toBeNull()
  })

  it('has no stream URL when the event is encrypted', async () => {
    const { repository } = setup(video(EventType.RoomMessageEncrypted))

    expect(
      await repository.fetchAttachmentStreamUrl(ROOM_ID, EVENT_ID)
    ).toBeNull()
  })
})

describe('an attachment of a message held in the local timeline', () => {
  async function held(): Promise<Setup> {
    const each = setup(video())
    await each.room.addLiveEvents([new MatrixEvent(video())], {
      addToState: false
    })
    return each
  }

  it('downloads without asking the server for the event', async () => {
    const { repository, fetchRoomEvent } = await held()

    const result = await repository.fetchAttachmentContent(ROOM_ID, EVENT_ID)

    expect(result.ok).toBe(true)
    expect(fetchRoomEvent).not.toHaveBeenCalled()
  })

  it('streams without asking the server for the event', async () => {
    const { repository, fetchRoomEvent } = await held()

    const url = await repository.fetchAttachmentStreamUrl(ROOM_ID, EVENT_ID)

    expect(url).not.toBeNull()
    expect(fetchRoomEvent).not.toHaveBeenCalled()
  })
})
