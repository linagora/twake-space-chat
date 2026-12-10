import {
  createClient,
  EventStatus,
  EventTimeline,
  EventType,
  type MatrixClient,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'
import {
  type EventEncryptionInfo,
  EventShieldColour,
  EventShieldReason
} from 'matrix-js-sdk/lib/crypto-api'

import { MatrixAccountPrefs } from './MatrixAccountPrefs'
import { MatrixNotificationSettings } from './MatrixNotificationSettings'
import { MatrixTimelines } from './MatrixTimelines'

// Issue #1448: in an encrypted room the client alone can tell whether a
// message was encrypted, and by which device; the homeserver is not trusted
// for it. Each message read gets a `shield`, absent when the encryption
// vouched for it:
// - `not_encrypted`: an `m.room.message` that arrived in the clear in a room
//   encrypted by its state or by what the crypto remembers
//   (`CryptoApi.isEncryptionEnabledInRoom`). The SDK says nothing of it:
//   `getEncryptionInfoForEvent` answers null for a clear event, and
//   `EventShieldReason.SENT_IN_CLEAR` « has never been used » (types of
//   matrix-js-sdk 43, crypto-api/index.d.ts);
// - `unverified_device`: an encrypted message the crypto gives a red shield
//   for a device its owner did not sign (`UNSIGNED_DEVICE`), a device it
//   does not know (`UNKNOWN_DEVICE`), or a device of another user than the
//   sender (`MISMATCHED_SENDER`), as `getEncryptionInfoForEvent` answers.
// A grey shield for a person not verified (`UNVERIFIED_IDENTITY`) is no
// mark: it would be on nearly every message.

const ROOM_ID = '!room:twake.app'
const ME = '@me:twake.app'
const MALLORY = '@mallory:twake.app'

const ENCRYPTION = new MatrixEvent({
  type: EventType.RoomEncryption,
  state_key: '',
  sender: ME,
  event_id: '$encryption',
  room_id: ROOM_ID,
  content: { algorithm: 'm.megolm.v1.aes-sha2' }
})

const textEvent = (
  eventId: string,
  sender: string,
  ts: number,
  extra: Record<string, unknown> = {}
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM_ID,
    sender,
    type: EventType.RoomMessage,
    origin_server_ts: ts,
    content: { msgtype: 'm.text', body: `text of ${eventId}`, ...extra }
  })

/** A message that arrived encrypted, decrypted on this device. */
const decrypted = (
  eventId: string,
  sender: string,
  ts: number
): MatrixEvent => {
  const event = textEvent(eventId, sender, ts)
  event.makeEncrypted(
    EventType.RoomMessageEncrypted,
    { algorithm: 'm.megolm.v1.aes-sha2', ciphertext: 'secret' },
    'sender-curve25519-key',
    'sender-ed25519-key'
  )
  return event
}

interface Setup {
  /** The room holds m.room.encryption in its state. */
  hasEncryptionState: boolean
  /** The crypto remembers the room as encrypted. */
  cryptoRemembers: boolean
  /** What the crypto says of each encrypted event, by id. */
  infos?: Record<string, EventEncryptionInfo>
  /** The crypto fails to tell the encryption of an event. */
  infoFails?: boolean
}

async function timelinesWith(
  setup: Setup,
  events: MatrixEvent[]
): Promise<{ timelines: MatrixTimelines; room: Room; client: MatrixClient }> {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const room = new Room(ROOM_ID, client, ME)
  room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents([
      new MatrixEvent({
        type: EventType.RoomCreate,
        state_key: '',
        sender: ME,
        event_id: '$create',
        room_id: ROOM_ID,
        content: {}
      }),
      ...(setup.hasEncryptionState ? [ENCRYPTION] : [])
    ])
  await room.addLiveEvents(events, { addToState: false })
  client.store.storeRoom(room)
  jest.spyOn(client, 'getCrypto').mockReturnValue({
    isEncryptionEnabledInRoom: (roomId: string) =>
      Promise.resolve(roomId === ROOM_ID && setup.cryptoRemembers),
    getEncryptionInfoForEvent: (event: MatrixEvent) => {
      if (setup.infoFails) return Promise.reject(new Error('store closed'))
      if (!event.isEncrypted()) return Promise.resolve(null)
      return Promise.resolve(
        setup.infos?.[event.getId() ?? ''] ?? {
          shieldColour: EventShieldColour.NONE,
          shieldReason: null
        }
      )
    }
  } as never)
  jest.spyOn(client, 'decryptEventIfNeeded').mockResolvedValue()
  const timelines = new MatrixTimelines(
    client,
    new MatrixAccountPrefs(client, () => undefined),
    new MatrixNotificationSettings(client),
    () => undefined
  )
  return { timelines, room, client }
}

const shieldsOf = (
  messages: readonly { id: string; shield?: unknown }[]
): [string, unknown][] => messages.map(message => [message.id, message.shield])

const red = (reason: EventShieldReason): EventEncryptionInfo => ({
  shieldColour: EventShieldColour.RED,
  shieldReason: reason
})

describe('MatrixTimelines, a message that arrived in the clear', () => {
  it('is marked not encrypted in an encrypted room', async () => {
    const { timelines } = await timelinesWith(
      { hasEncryptionState: true, cryptoRemembers: true },
      [decrypted('$sealed', MALLORY, 1), textEvent('$clear', MALLORY, 2)]
    )

    expect(shieldsOf(await timelines.fetchRoomMessages(ROOM_ID))).toEqual([
      ['$sealed', undefined],
      ['$clear', 'not_encrypted']
    ])
  })

  it('is marked not encrypted in a room whose state lost m.room.encryption, the crypto remembering it', async () => {
    const { timelines } = await timelinesWith(
      { hasEncryptionState: false, cryptoRemembers: true },
      [textEvent('$clear', MALLORY, 1)]
    )

    expect(shieldsOf(await timelines.fetchRoomMessages(ROOM_ID))).toEqual([
      ['$clear', 'not_encrypted']
    ])
  })

  it('is not marked in a room in the clear', async () => {
    const { timelines } = await timelinesWith(
      { hasEncryptionState: false, cryptoRemembers: false },
      [textEvent('$clear', MALLORY, 1)]
    )

    expect(shieldsOf(await timelines.fetchRoomMessages(ROOM_ID))).toEqual([
      ['$clear', undefined]
    ])
  })

  it('leaves a message of the user on its way unmarked: it is encrypted as it goes', async () => {
    const pending = textEvent('~local', ME, 1)
    pending.setStatus(EventStatus.SENDING)
    const { timelines } = await timelinesWith(
      { hasEncryptionState: true, cryptoRemembers: true },
      [pending]
    )

    expect(shieldsOf(await timelines.fetchRoomMessages(ROOM_ID))).toEqual([
      ['~local', undefined]
    ])
  })

  it('leaves a deleted message unmarked: nothing is left to vouch for', async () => {
    const gone = new MatrixEvent({
      event_id: '$gone',
      room_id: ROOM_ID,
      sender: MALLORY,
      type: EventType.RoomMessage,
      origin_server_ts: 1,
      content: {},
      unsigned: {
        redacted_because: {
          event_id: '$redaction',
          type: EventType.RoomRedaction,
          sender: MALLORY,
          origin_server_ts: 2,
          content: {},
          unsigned: {}
        }
      }
    })
    const { timelines } = await timelinesWith(
      { hasEncryptionState: true, cryptoRemembers: true },
      [gone]
    )

    const messages = await timelines.fetchRoomMessages(ROOM_ID)
    expect(messages.map(message => message.notice)).toEqual(['deleted'])
    expect(shieldsOf(messages)).toEqual([['$gone', undefined]])
  })

  it('is marked in a thread too', async () => {
    const root = decrypted('$root', ME, 1)
    const reply = textEvent('$forged', MALLORY, 2, {
      'm.relates_to': { rel_type: 'm.thread', event_id: '$root' }
    })
    const { timelines, room } = await timelinesWith(
      { hasEncryptionState: true, cryptoRemembers: true },
      [root]
    )
    room.createThread('$root', root, [], false).addEvents([reply], false)

    expect(
      shieldsOf((await timelines.fetchThreadMessages(ROOM_ID, '$root')) ?? [])
    ).toEqual([
      ['$root', undefined],
      ['$forged', 'not_encrypted']
    ])
  })
})

describe('MatrixTimelines, a message from a device the encryption did not vouch for', () => {
  it.each([
    ['its owner did not sign', EventShieldReason.UNSIGNED_DEVICE],
    ['it does not know, or was deleted', EventShieldReason.UNKNOWN_DEVICE],
    ['of another user than the sender', EventShieldReason.MISMATCHED_SENDER]
  ])('is marked unverified_device from a device %s', async (_case, reason) => {
    const { timelines } = await timelinesWith(
      {
        hasEncryptionState: true,
        cryptoRemembers: true,
        infos: { $odd: red(reason) }
      },
      [decrypted('$fine', MALLORY, 1), decrypted('$odd', MALLORY, 2)]
    )

    expect(shieldsOf(await timelines.fetchRoomMessages(ROOM_ID))).toEqual([
      ['$fine', undefined],
      ['$odd', 'unverified_device']
    ])
  })

  it('is not marked for a person not verified: a grey shield is no mark', async () => {
    const { timelines } = await timelinesWith(
      {
        hasEncryptionState: true,
        cryptoRemembers: true,
        infos: {
          $grey: {
            shieldColour: EventShieldColour.GREY,
            shieldReason: EventShieldReason.UNVERIFIED_IDENTITY
          }
        }
      },
      [decrypted('$grey', MALLORY, 1)]
    )

    expect(shieldsOf(await timelines.fetchRoomMessages(ROOM_ID))).toEqual([
      ['$grey', undefined]
    ])
  })

  it('still lists the messages when the crypto cannot tell', async () => {
    const { timelines } = await timelinesWith(
      { hasEncryptionState: true, cryptoRemembers: true, infoFails: true },
      [decrypted('$sealed', MALLORY, 1)]
    )

    expect(
      (await timelines.fetchRoomMessages(ROOM_ID)).map(message => message.id)
    ).toEqual(['$sealed'])
  })
})
