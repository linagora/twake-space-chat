// Clément, 2026-11-26 (« option A »): the message a link points at, for its
// quote card. Read with the rights of the reader: from the timeline when it
// is held there, else by one request for the event, decrypted on the device;
// never through the link preview of the homeserver. Null when the reader
// cannot read it. The real client, without a network.
import {
  EventType,
  type IEvent,
  type MatrixClient,
  MatrixEvent,
  type Room
} from 'matrix-js-sdk'
import { SlidingSync } from 'matrix-js-sdk/lib/sliding-sync'

import { MatrixChatRepository } from './MatrixChatRepository'
import { makeStateRoom, ME, ROOM_ID } from './testing'

const BOB = '@bob:twake.app'
const AVATAR = 'mxc://twake.app/bob'
const SENT_AT = 1_741_953_600_000

/** What the server holds of a message of Bob. */
const raw = (
  eventId: string,
  content: Record<string, unknown>,
  more: Partial<IEvent> = {}
): Partial<IEvent> => ({
  event_id: eventId,
  room_id: ROOM_ID,
  sender: BOB,
  type: EventType.RoomMessage,
  origin_server_ts: SENT_AT,
  content,
  ...more
})

const text = (eventId: string, body: string): Partial<IEvent> =>
  raw(eventId, { msgtype: 'm.text', body })

interface Setup {
  client: MatrixClient
  room: Room
  repository: MatrixChatRepository
  /** The requests for one event of a room. */
  asked: jest.SpyInstance
  previewed: jest.SpyInstance
}

/**
 * « Design », which Bob (with a name and a picture) and the user joined; the
 * server answers `onServer` to a request for an event, and refuses any other.
 */
function setup(onServer: Record<string, Partial<IEvent>> = {}): Setup {
  const room = makeStateRoom([
    { type: EventType.RoomName, content: { name: 'Design' } },
    {
      type: EventType.RoomMember,
      stateKey: ME,
      content: { membership: 'join', displayname: 'Me' }
    },
    {
      type: EventType.RoomMember,
      stateKey: BOB,
      sender: BOB,
      content: { membership: 'join', displayname: 'Bob', avatar_url: AVATAR }
    }
  ])
  const client = room.client
  client.store.storeRoom(room)
  jest.spyOn(client, 'getUserId').mockReturnValue(ME)
  const asked = jest
    .spyOn(client, 'fetchRoomEvent')
    .mockImplementation((_roomId, eventId) => {
      const found = onServer[eventId]
      return found
        ? Promise.resolve(found)
        : Promise.reject(new Error('M_FORBIDDEN'))
    })
  // No crypto here: what arrives encrypted stays so
  jest.spyOn(client, 'decryptEventIfNeeded').mockResolvedValue(undefined)
  return {
    client,
    room,
    asked,
    previewed: jest.spyOn(client, 'getUrlPreview'),
    repository: new MatrixChatRepository(
      client,
      new SlidingSync('https://matrix.twake.app', new Map(), {}, client, 30_000)
    )
  }
}

afterEach(() => {
  jest.restoreAllMocks()
})

describe('MatrixChatRepository.fetchLinkedMessage', () => {
  it('reads a message the timeline holds without asking the server', async () => {
    const { room, repository, asked, previewed } = setup()
    await room.addLiveEvents(
      [new MatrixEvent(text('$held', 'The mockups are ready.'))],
      { addToState: false }
    )

    expect(await repository.fetchLinkedMessage(ROOM_ID, '$held')).toEqual({
      roomId: ROOM_ID,
      eventId: '$held',
      roomName: 'Design',
      senderId: BOB,
      senderName: 'Bob',
      senderAvatarUrl: AVATAR,
      sentAt: SENT_AT,
      text: 'The mockups are ready.',
      isDeleted: false,
      attachment: null
    })
    expect(asked).not.toHaveBeenCalled()
    expect(previewed).not.toHaveBeenCalled()
  })

  it('asks the server once for a message out of the timeline, and names its sender as the room does', async () => {
    const { repository, asked, previewed } = setup({
      $old: text('$old', 'From last year.')
    })

    const first = await repository.fetchLinkedMessage(ROOM_ID, '$old')
    const second = await repository.fetchLinkedMessage(ROOM_ID, '$old')

    expect(first).toMatchObject({
      roomId: ROOM_ID,
      eventId: '$old',
      roomName: 'Design',
      senderId: BOB,
      senderName: 'Bob',
      senderAvatarUrl: AVATAR,
      sentAt: SENT_AT,
      text: 'From last year.',
      isDeleted: false
    })
    expect(second).toEqual(first)
    expect(asked).toHaveBeenCalledTimes(1)
    expect(asked).toHaveBeenCalledWith(ROOM_ID, '$old')
    expect(previewed).not.toHaveBeenCalled()
  })

  it('gives the file of a linked message', async () => {
    const { repository } = setup({
      $picture: raw('$picture', {
        msgtype: 'm.image',
        body: 'mockup.png',
        url: 'mxc://twake.app/mockup',
        info: { mimetype: 'image/png', size: 4, w: 800, h: 600 }
      })
    })

    const linked = await repository.fetchLinkedMessage(ROOM_ID, '$picture')

    expect(linked?.attachment).toMatchObject({
      kind: 'image',
      name: 'mockup.png',
      mimeType: 'image/png'
    })
  })

  it('says a deleted message is deleted, with who, where and when, without text nor file', async () => {
    const { repository } = setup({
      $deleted: raw(
        '$deleted',
        {},
        {
          unsigned: {
            redacted_because: {
              event_id: '$redaction',
              room_id: ROOM_ID,
              sender: BOB,
              type: EventType.RoomRedaction,
              origin_server_ts: SENT_AT + 1,
              content: {},
              redacts: '$deleted'
            } as never
          }
        }
      )
    })

    expect(await repository.fetchLinkedMessage(ROOM_ID, '$deleted')).toEqual({
      roomId: ROOM_ID,
      eventId: '$deleted',
      roomName: 'Design',
      senderId: BOB,
      senderName: 'Bob',
      senderAvatarUrl: AVATAR,
      sentAt: SENT_AT,
      text: '',
      isDeleted: true,
      attachment: null
    })
  })

  it('reads nothing when the server refuses the message or has none', async () => {
    const { repository } = setup()

    expect(await repository.fetchLinkedMessage(ROOM_ID, '$refused')).toBeNull()
  })

  it('reads nothing in a room the user is not in', async () => {
    const { repository } = setup({
      $elsewhere: text('$elsewhere', 'Not for you.')
    })

    expect(
      await repository.fetchLinkedMessage('!elsewhere:twake.app', '$elsewhere')
    ).toBeNull()
  })

  it('reads nothing of a message this device cannot decrypt', async () => {
    const { repository } = setup({
      $secret: raw(
        '$secret',
        {
          algorithm: 'm.megolm.v1.aes-sha2',
          ciphertext: 'AwgAE',
          session_id: 'session',
          sender_key: 'key',
          device_id: 'DEVICE'
        },
        { type: EventType.RoomMessageEncrypted }
      )
    })

    expect(await repository.fetchLinkedMessage(ROOM_ID, '$secret')).toBeNull()
  })
})
