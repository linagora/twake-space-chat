import {
  EventType,
  MatrixEvent,
  type IEvent,
  type MatrixClient
} from 'matrix-js-sdk'

import { MEETING_KEY, type MeetingContent } from '@/domain/extensions'

import { MatrixMessageSender } from './MatrixMessageSender'
import { MatrixRoomMeetings } from './MatrixRoomMeetings'
import { makeRoom, ME, ROOM_ID } from './testing'

/*
 * The meetings associated with a room (lot 3 of « Meetings in Chat », plan
 * of 2026-11-20, « Encrypted rooms » decided by Clément on 2026-11-25), kept
 * as Matrix state (D418: a name under `app.twake.*`):
 * - one state event per meeting, `app.twake.chat.meeting`, its state key an
 *   opaque random id, never the uid of Calendar nor an event id;
 * - in a room in the clear, its content is the meeting as the card reads it;
 * - in an encrypted room, `{ event_id }`: the encrypted card holds the
 *   meeting, read from its content as first sent (an edit is ignored);
 * - removed: an empty content; an empty or unreadable content is no meeting;
 * - a pointer whose target is redacted, missing or undecryptable is a
 *   meeting whose details are unavailable (still removable);
 * - who may change them: who may send that state event (`state_default`
 *   unless the room names the type), as the pins check it.
 */

const TYPE = 'app.twake.chat.meeting'
const BOB = '@bob:twake.app'
const CARD = '$card'
/** The id the server gives the next card sent from here. */
const NEW_CARD = '$card-new'

const KEY: MeetingContent = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2099-01-05T10:00:00Z',
  end: '2099-01-05T11:00:00Z',
  all_day: false,
  time_zone: 'Europe/Paris',
  video_conference_url: 'https://meet.twake.test/abc-defg-hij',
  url: 'https://twake.test/calendar/events/uid-1',
  attendees: [{ user_id: BOB, name: 'Bob Martin' }]
}

const OTHER_KEY: MeetingContent = {
  ...KEY,
  uid: 'uid-2',
  title: 'Retro',
  start: '2099-01-06T10:00:00Z',
  end: '2099-01-06T11:00:00Z'
}

/** The meeting as `fetchRoomMeetings` gives it back. */
const MEETING = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2099-01-05T10:00:00Z',
  end: '2099-01-05T11:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: 'https://meet.twake.test/abc-defg-hij',
  url: 'https://twake.test/calendar/events/uid-1',
  attendees: [{ userId: BOB, name: 'Bob Martin' }]
}

const state = (
  type: string,
  stateKey: string,
  content: Record<string, unknown>
): MatrixEvent =>
  new MatrixEvent({
    event_id: `$${type}-${stateKey}`,
    room_id: ROOM_ID,
    sender: ME,
    type,
    state_key: stateKey,
    origin_server_ts: 1,
    content
  })

/** The card of a meeting, as « Schedule a meeting » sends it (D769). */
const card = (
  eventId: string,
  key: MeetingContent,
  extra: Partial<IEvent> = {}
): Partial<IEvent> => ({
  event_id: eventId,
  room_id: ROOM_ID,
  sender: BOB,
  type: EventType.RoomMessage,
  origin_server_ts: 2,
  content: { msgtype: 'm.text', body: `📅 ${key.title}`, [MEETING_KEY]: key },
  ...extra
})

/** A card as the server holds it in an encrypted room: unreadable as such. */
const encryptedCard = (eventId: string): Partial<IEvent> => ({
  event_id: eventId,
  room_id: ROOM_ID,
  sender: BOB,
  type: EventType.RoomMessageEncrypted,
  origin_server_ts: 2,
  content: {
    algorithm: 'm.megolm.v1.aes-sha2',
    ciphertext: 'AwgAEnACgAkLmt6qF84IK++J7UDH2Za1YVchHyprqTqsg',
    session_id: 'session',
    sender_key: 'key',
    device_id: 'DEVICE'
  }
})

type Crypto = Parameters<MatrixEvent['attemptDecryption']>[0]

/**
 * The crypto of the client, for the card of `key`: it fails while the keys
 * of the card have not arrived, as the Rust crypto does, then decrypts it.
 * `arrive` then decrypts again every event that waited for them, as the
 * crypto does when keys come (`isRetry`).
 */
function cryptoAwaitingKeys(
  client: MatrixClient,
  key: MeetingContent
): { arrive: () => Promise<void> } {
  let hasKeys = false
  const waiting: MatrixEvent[] = []
  const decrypting: Pick<Crypto, 'decryptEvent'> = {
    decryptEvent: () =>
      hasKeys
        ? Promise.resolve({
            clearEvent: {
              type: EventType.RoomMessage,
              content: {
                msgtype: 'm.text',
                body: `📅 ${key.title}`,
                [MEETING_KEY]: key
              }
            }
          })
        : Promise.reject(new Error('The sender has not sent the keys'))
  }
  // An event asks its crypto for nothing else
  const crypto = decrypting as Crypto
  jest.spyOn(client, 'decryptEventIfNeeded').mockImplementation(async event => {
    waiting.push(event)
    await event.attemptDecryption(crypto)
  })
  return {
    arrive: async () => {
      hasKeys = true
      await Promise.all(
        waiting.map(event => event.attemptDecryption(crypto, { isRetry: true }))
      )
    }
  }
}

interface Seed {
  isEncrypted?: boolean
  /** The power level of the user; the state needs 50 (`state_default`). */
  ownLevel?: number
  /** The power level the room asks for the type, when it names it. */
  typeLevel?: number
  /** The associations of the room: content by state key. */
  meetings?: Record<string, Record<string, unknown>>
  /** The events the server holds, out of the timeline, by id. */
  events?: Record<string, Partial<IEvent>>
  /** The events of the timeline of the room. */
  timeline?: Partial<IEvent>[]
}

/** A spy of the client, read for the arguments it was called with. */
interface SentCalls {
  mock: { calls: readonly (readonly unknown[])[] }
}

/** The spy of a method of the client, typed as the method. */
type SpyOf<K extends 'sendStateEvent' | 'sendEvent'> = jest.SpyInstance<
  ReturnType<MatrixClient[K]>,
  Parameters<MatrixClient[K]>
>

interface Subject {
  meetings: MatrixRoomMeetings
  client: MatrixClient
  /** Tells the screens the meetings changed. */
  notify: jest.Mock<undefined, []>
  sendStateEvent: SpyOf<'sendStateEvent'>
  sendEvent: SpyOf<'sendEvent'>
}

async function setup({
  isEncrypted = false,
  ownLevel = 50,
  typeLevel,
  meetings = {},
  events = {},
  timeline = []
}: Seed = {}): Promise<Subject> {
  const room = makeRoom()
  const client = room.client
  jest.spyOn(client, 'getRoom').mockReturnValue(room)
  jest.spyOn(client, 'getUserId').mockReturnValue(ME)
  await room.addLiveEvents(
    [
      state(EventType.RoomCreate, '', { creator: ME }),
      state(EventType.RoomMember, ME, { membership: 'join' }),
      state(EventType.RoomPowerLevels, '', {
        users: { [ME]: ownLevel },
        users_default: 0,
        state_default: 50,
        events: typeLevel === undefined ? {} : { [TYPE]: typeLevel }
      }),
      ...(isEncrypted
        ? [
            state(EventType.RoomEncryption, '', {
              algorithm: 'm.megolm.v1.aes-sha2'
            })
          ]
        : []),
      ...Object.entries(meetings).map(([stateKey, content]) =>
        state(TYPE, stateKey, content)
      )
    ],
    { addToState: true }
  )
  if (timeline.length > 0) {
    await room.addLiveEvents(
      timeline.map(raw => new MatrixEvent(raw)),
      { addToState: false }
    )
  }
  jest
    .spyOn(client, 'fetchRoomEvent')
    .mockImplementation((_roomId, eventId) => {
      const raw = events[eventId] ?? timeline.find(e => e.event_id === eventId)
      return raw
        ? Promise.resolve(raw)
        : Promise.reject(new Error('M_NOT_FOUND'))
    })
  jest.spyOn(client, 'decryptEventIfNeeded').mockResolvedValue(undefined)
  const sendStateEvent = jest
    .spyOn(client, 'sendStateEvent')
    .mockResolvedValue({ event_id: '$state' })
  // Every message goes out through it, `sendMessage` too
  const sendEvent = jest
    .spyOn(client, 'sendEvent')
    .mockResolvedValue({ event_id: NEW_CARD })
  const sender = new MatrixMessageSender(client, () => undefined)
  const notify = jest.fn<undefined, []>()
  return {
    meetings: new MatrixRoomMeetings(client, sender, notify),
    client,
    notify,
    sendStateEvent,
    sendEvent
  }
}

/** The state events of the type sent: content and state key. */
const statesSent = (
  sendStateEvent: SentCalls
): { content: unknown; stateKey: unknown }[] =>
  sendStateEvent.mock.calls
    .filter(([roomId, type]) => roomId === ROOM_ID && type === TYPE)
    .map(([, , content, stateKey]) => ({ content, stateKey }))

/** The meetings of the messages sent, in order. */
const cardsSent = (sendEvent: SentCalls): unknown[] =>
  sendEvent.mock.calls.flatMap(args => {
    const content = args.find(
      (arg: unknown): arg is Record<string, unknown> =>
        typeof arg === 'object' && arg !== null && 'msgtype' in arg
    )
    return content ? [content[MEETING_KEY]] : []
  })

describe('MatrixRoomMeetings', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  describe('in a room in the clear', () => {
    it('reads each meeting from its state, its id the state key', async () => {
      const { meetings } = await setup({ meetings: { k1: { ...KEY } } })

      expect(await meetings.fetchRoomMeetings(ROOM_ID)).toEqual({
        meetings: [{ id: 'k1', meeting: MEETING }],
        canChange: true
      })
    })

    it('reads no meeting in an empty content (removed) nor in one that is no meeting', async () => {
      const { meetings } = await setup({
        meetings: {
          removed: {},
          broken: { title: 42 },
          kept: { ...KEY }
        }
      })

      const { meetings: listed } = await meetings.fetchRoomMeetings(ROOM_ID)

      expect(listed.map(entry => entry.id)).toEqual(['kept'])
    })

    it('associates a card of the timeline: its meeting goes into the state, under a key of its own', async () => {
      const { meetings, sendStateEvent, sendEvent } = await setup({
        timeline: [card(CARD, KEY)]
      })

      expect(await meetings.saveRoomMeeting(ROOM_ID, CARD)).toEqual({
        ok: true
      })

      const [sent] = statesSent(sendStateEvent)
      expect(sent?.content).toEqual(KEY)
      // Opaque: neither the uid of Calendar nor the id of an event
      expect(typeof sent?.stateKey).toBe('string')
      expect(sent?.stateKey).not.toBe('')
      expect(sent?.stateKey).not.toBe(KEY.uid)
      expect(sent?.stateKey).not.toBe(CARD)
      // Nothing new in the timeline
      expect(sendEvent).not.toHaveBeenCalled()
    })

    it('gives two meetings two keys', async () => {
      const { meetings, sendStateEvent } = await setup({
        timeline: [card(CARD, KEY), card('$other', OTHER_KEY)]
      })

      await meetings.saveRoomMeeting(ROOM_ID, CARD)
      await meetings.saveRoomMeeting(ROOM_ID, '$other')

      const keys = statesSent(sendStateEvent).map(sent => sent.stateKey)
      expect(keys).toHaveLength(2)
      expect(new Set(keys).size).toBe(2)
    })

    it('sends a new meeting as its card and keeps the meeting itself in the state', async () => {
      const { meetings, sendStateEvent, sendEvent } = await setup()

      expect(
        await meetings.saveNewRoomMeeting(ROOM_ID, '📅 Sprint review', MEETING)
      ).toEqual({ ok: true })

      expect(cardsSent(sendEvent)).toEqual([KEY])
      expect(statesSent(sendStateEvent).map(sent => sent.content)).toEqual([
        KEY
      ])
    })

    it('shares a meeting again as a new card, and leaves the state as it is', async () => {
      const { meetings, sendStateEvent, sendEvent } = await setup({
        meetings: { k1: { ...KEY } }
      })

      expect(await meetings.saveMeetingShared(ROOM_ID, 'k1')).toEqual({
        ok: true
      })

      expect(cardsSent(sendEvent)).toEqual([KEY])
      expect(statesSent(sendStateEvent)).toEqual([])
    })

    // The body every Matrix client reads (Clément, 2026-12-03): the
    // occurrence on or next of a series, the key keeps the master
    describe('a series shared again', () => {
      const SERIES: MeetingContent = {
        ...KEY,
        start: '2026-06-01T09:00:00Z',
        end: '2026-06-01T10:00:00Z',
        time_zone: 'UTC',
        recurrence: { rrule: 'FREQ=DAILY', exdates: [], overrides: [] }
      }
      const bodySent = (sendEvent: SentCalls): string[] =>
        sendEvent.mock.calls.flatMap(args => {
          const content = args.find(
            (arg: unknown): arg is Record<string, unknown> =>
              typeof arg === 'object' && arg !== null && 'msgtype' in arg
          )
          return content ? [String(content.body)] : []
        })

      afterEach(() => {
        jest.useRealTimers()
      })

      it('gives the day of its next occurrence in the text, and keeps its master in the key', async () => {
        const { meetings, sendEvent } = await setup({
          meetings: { k1: { ...SERIES } }
        })
        jest.useFakeTimers({
          now: new Date('2026-11-25T12:00:00Z'),
          doNotFake: [
            'nextTick',
            'queueMicrotask',
            'setImmediate',
            'clearImmediate',
            'setTimeout',
            'clearTimeout',
            'setInterval',
            'clearInterval'
          ]
        })

        expect(await meetings.saveMeetingShared(ROOM_ID, 'k1')).toEqual({
          ok: true
        })

        const [body] = bodySent(sendEvent)
        expect(body).toContain('November')
        expect(body).toMatch(/\b26\b/)
        expect(body).not.toContain('June')
        expect(cardsSent(sendEvent)).toEqual([SERIES])
      })
    })

    it('removes a meeting by emptying its state', async () => {
      const { meetings, sendStateEvent } = await setup({
        meetings: { k1: { ...KEY } }
      })

      expect(await meetings.saveMeetingRemoved(ROOM_ID, 'k1')).toEqual({
        ok: true
      })

      expect(statesSent(sendStateEvent)).toEqual([
        { content: {}, stateKey: 'k1' }
      ])
    })

    it('says the server refused a change', async () => {
      const { meetings, sendStateEvent } = await setup({
        meetings: { k1: { ...KEY } }
      })
      sendStateEvent.mockRejectedValue(new Error('M_FORBIDDEN'))

      const result = await meetings.saveMeetingRemoved(ROOM_ID, 'k1')

      expect(result.ok).toBe(false)
    })
  })

  describe('who may change them', () => {
    it('lets a member who may send the state of the room change them', async () => {
      const { meetings } = await setup({ ownLevel: 50 })

      expect((await meetings.fetchRoomMeetings(ROOM_ID)).canChange).toBe(true)
    })

    it('does not let a member below the level of the state change them', async () => {
      const { meetings } = await setup({ ownLevel: 0 })

      expect((await meetings.fetchRoomMeetings(ROOM_ID)).canChange).toBe(false)
    })

    it('follows the level the room asks for the type itself', async () => {
      const { meetings } = await setup({ ownLevel: 0, typeLevel: 0 })

      expect((await meetings.fetchRoomMeetings(ROOM_ID)).canChange).toBe(true)
    })
  })

  describe('in an encrypted room', () => {
    it('reads the meeting of the card the state points to', async () => {
      const { meetings } = await setup({
        isEncrypted: true,
        meetings: { k1: { event_id: CARD } },
        events: { [CARD]: card(CARD, KEY) }
      })

      expect(await meetings.fetchRoomMeetings(ROOM_ID)).toEqual({
        meetings: [{ id: 'k1', meeting: MEETING }],
        canChange: true
      })
    })

    it('reads the card as first sent, never an edit of it', async () => {
      const edited = { ...KEY, title: 'Edited by Bob' }
      const { meetings } = await setup({
        isEncrypted: true,
        meetings: { k1: { event_id: CARD } },
        events: {
          [CARD]: card(CARD, KEY, {
            unsigned: {
              'm.relations': {
                'm.replace': {
                  event_id: '$edit',
                  room_id: ROOM_ID,
                  sender: BOB,
                  type: EventType.RoomMessage,
                  origin_server_ts: 3,
                  content: {
                    msgtype: 'm.text',
                    body: '* 📅 Edited by Bob',
                    'm.new_content': {
                      msgtype: 'm.text',
                      body: '📅 Edited by Bob',
                      [MEETING_KEY]: edited
                    },
                    'm.relates_to': { rel_type: 'm.replace', event_id: CARD }
                  }
                }
              }
            }
          })
        }
      })

      const { meetings: listed } = await meetings.fetchRoomMeetings(ROOM_ID)

      expect(listed.map(entry => entry.meeting?.title)).toEqual([
        'Sprint review'
      ])
    })

    it.each([
      ['deleted for everyone', '$redacted'],
      ['missing from the server', '$missing'],
      ['not decrypted', '$undecryptable']
    ])(
      'keeps a pointer to a card %s, its details unavailable',
      async (_case, eventId) => {
        const { meetings } = await setup({
          isEncrypted: true,
          meetings: { k1: { event_id: eventId } },
          events: {
            $redacted: card('$redacted', KEY, {
              content: {},
              unsigned: {
                redacted_because: {
                  event_id: '$redaction',
                  type: EventType.RoomRedaction,
                  sender: BOB,
                  origin_server_ts: 3,
                  content: {},
                  unsigned: {}
                }
              }
            }),
            $undecryptable: encryptedCard('$undecryptable')
          }
        })

        expect(await meetings.fetchRoomMeetings(ROOM_ID)).toEqual({
          meetings: [{ id: 'k1', meeting: null }],
          canChange: true
        })
      }
    )

    it('associates a card of the timeline by pointing to it, nothing of the meeting in the state', async () => {
      const { meetings, sendStateEvent, sendEvent } = await setup({
        isEncrypted: true,
        timeline: [card(CARD, KEY)]
      })

      expect(await meetings.saveRoomMeeting(ROOM_ID, CARD)).toEqual({
        ok: true
      })

      const [sent] = statesSent(sendStateEvent)
      expect(sent?.content).toEqual({ event_id: CARD })
      expect(sent?.stateKey).not.toBe(KEY.uid)
      expect(sent?.stateKey).not.toBe(CARD)
      expect(sendEvent).not.toHaveBeenCalled()
    })

    it('sends a new meeting as its card, then points to that card', async () => {
      const { meetings, sendStateEvent, sendEvent } = await setup({
        isEncrypted: true
      })

      expect(
        await meetings.saveNewRoomMeeting(ROOM_ID, '📅 Sprint review', MEETING)
      ).toEqual({ ok: true })

      expect(cardsSent(sendEvent)).toEqual([KEY])
      expect(statesSent(sendStateEvent).map(sent => sent.content)).toEqual([
        { event_id: NEW_CARD }
      ])
    })

    it('shares a meeting again as a new card, and moves the pointer of the same key to it', async () => {
      const { meetings, sendStateEvent, sendEvent } = await setup({
        isEncrypted: true,
        meetings: { k1: { event_id: CARD } },
        events: { [CARD]: card(CARD, KEY) }
      })

      expect(await meetings.saveMeetingShared(ROOM_ID, 'k1')).toEqual({
        ok: true
      })

      expect(cardsSent(sendEvent)).toEqual([KEY])
      expect(statesSent(sendStateEvent)).toEqual([
        { content: { event_id: NEW_CARD }, stateKey: 'k1' }
      ])
    })

    it('removes a pointer whose card cannot be read', async () => {
      const { meetings, sendStateEvent } = await setup({
        isEncrypted: true,
        meetings: { k1: { event_id: '$missing' } }
      })

      expect(await meetings.saveMeetingRemoved(ROOM_ID, 'k1')).toEqual({
        ok: true
      })

      expect(statesSent(sendStateEvent)).toEqual([
        { content: {}, stateKey: 'k1' }
      ])
    })

    it('refuses to share a meeting whose details cannot be read, and sends nothing', async () => {
      const { meetings, sendStateEvent, sendEvent } = await setup({
        isEncrypted: true,
        meetings: { k1: { event_id: '$missing' } }
      })

      expect(await meetings.saveMeetingShared(ROOM_ID, 'k1')).toEqual({
        ok: false,
        error: 'request_failed'
      })

      expect(cardsSent(sendEvent)).toEqual([])
      expect(statesSent(sendStateEvent)).toEqual([])
    })
  })

  // The rule of the plan: the card of a target that failed to decrypt is
  // read again when its keys arrive
  describe('a card whose keys have not arrived yet', () => {
    const late = {
      isEncrypted: true,
      meetings: { k1: { event_id: '$late' } },
      events: { $late: encryptedCard('$late') }
    }

    it('reads its meeting once its keys arrive, and tells the screens', async () => {
      const { meetings, client, notify } = await setup(late)
      const keys = cryptoAwaitingKeys(client, KEY)
      expect(await meetings.fetchRoomMeetings(ROOM_ID)).toEqual({
        meetings: [{ id: 'k1', meeting: null }],
        canChange: true
      })
      expect(notify).not.toHaveBeenCalled()

      await keys.arrive()

      expect(notify).toHaveBeenCalled()
      expect(await meetings.fetchRoomMeetings(ROOM_ID)).toEqual({
        meetings: [{ id: 'k1', meeting: MEETING }],
        canChange: true
      })
    })

    it('tells the screens once, however often it was read before', async () => {
      const { meetings, client, notify } = await setup(late)
      const keys = cryptoAwaitingKeys(client, KEY)
      await meetings.fetchRoomMeetings(ROOM_ID)
      await meetings.fetchRoomMeetings(ROOM_ID)

      await keys.arrive()

      expect(notify).toHaveBeenCalledTimes(1)
    })
  })

  describe('what is not there', () => {
    it('refuses to associate a message that announces no meeting, and sends nothing', async () => {
      const { meetings, sendStateEvent } = await setup({
        timeline: [
          {
            event_id: '$text',
            room_id: ROOM_ID,
            sender: BOB,
            type: EventType.RoomMessage,
            origin_server_ts: 2,
            content: { msgtype: 'm.text', body: 'Hello' }
          }
        ]
      })

      expect(await meetings.saveRoomMeeting(ROOM_ID, '$text')).toEqual({
        ok: false,
        error: 'request_failed'
      })
      expect(statesSent(sendStateEvent)).toEqual([])
    })

    it('refuses to associate a message the room does not have', async () => {
      const { meetings, sendStateEvent } = await setup()

      expect(await meetings.saveRoomMeeting(ROOM_ID, '$nowhere')).toEqual({
        ok: false,
        error: 'request_failed'
      })
      expect(statesSent(sendStateEvent)).toEqual([])
    })

    it('refuses to share a meeting the room does not have, and sends nothing', async () => {
      const { meetings, sendStateEvent, sendEvent } = await setup({
        meetings: { k1: { ...KEY } }
      })

      expect(await meetings.saveMeetingShared(ROOM_ID, 'k2')).toEqual({
        ok: false,
        error: 'request_failed'
      })
      expect(cardsSent(sendEvent)).toEqual([])
      expect(statesSent(sendStateEvent)).toEqual([])
    })

    it('lists no meeting, and lets no one change them, in a room the client does not know', async () => {
      const { meetings, client } = await setup({ meetings: { k1: { ...KEY } } })
      jest.spyOn(client, 'getRoom').mockReturnValue(null)

      expect(await meetings.fetchRoomMeetings(ROOM_ID)).toEqual({
        meetings: [],
        canChange: false
      })
    })

    it('lists no meeting, and lets no one change them, without a signed-in user', async () => {
      const { meetings, client } = await setup({ meetings: { k1: { ...KEY } } })
      jest.spyOn(client, 'getUserId').mockReturnValue(null)

      expect(await meetings.fetchRoomMeetings(ROOM_ID)).toEqual({
        meetings: [],
        canChange: false
      })
    })

    it.each<[string, (meetings: MatrixRoomMeetings) => Promise<unknown>]>([
      ['associate a card', m => m.saveRoomMeeting(ROOM_ID, CARD)],
      [
        'send a new meeting',
        m => m.saveNewRoomMeeting(ROOM_ID, '📅 Sprint review', MEETING)
      ],
      ['share a meeting', m => m.saveMeetingShared(ROOM_ID, 'k1')],
      ['remove a meeting', m => m.saveMeetingRemoved(ROOM_ID, 'k1')]
    ])(
      'refuses to %s in a room the client does not know, and sends nothing',
      async (_case, write) => {
        const { meetings, client, sendStateEvent, sendEvent } = await setup({
          meetings: { k1: { ...KEY } },
          timeline: [card(CARD, KEY)]
        })
        jest.spyOn(client, 'getRoom').mockReturnValue(null)

        expect(await write(meetings)).toEqual({
          ok: false,
          error: 'room_not_found'
        })
        expect(cardsSent(sendEvent)).toEqual([])
        expect(statesSent(sendStateEvent)).toEqual([])
      }
    )
  })
})
