import { EventType, MatrixEvent } from 'matrix-js-sdk'
import { DecryptionFailureCode } from 'matrix-js-sdk/lib/crypto-api'

import { MEETING_KEY } from '@/domain/extensions'

import { readMessages, toForwardedContent } from './readMessages'
import { makeRoom, ME, ROOM_ID } from './testing'

/*
 * A meeting of Twake Calendar announced in a room (D769, updates D672): the
 * text every client reads, and the key `app.twake.chat.meeting` that Twake
 * Chat draws as a card. Any member, with any client, can send that key: what
 * cannot be read as a meeting stays the text it always was.
 */

const PIERRE = '@pierre:twake.app'

const BODY = [
  '📅 Sprint review',
  'Thursday, November 12, 2026, 10:00 – 11:00 AM GMT+1',
  'https://meet.twake.test/abc-defg-hij',
  'https://twake.test/calendar/events/uid-1'
].join('\n')

const KEY = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2026-11-12T09:00:00Z',
  end: '2026-11-12T10:00:00Z',
  all_day: false,
  time_zone: 'Europe/Paris',
  video_conference_url: 'https://meet.twake.test/abc-defg-hij',
  url: 'https://twake.test/calendar/events/uid-1',
  // By their Matrix id, never their address (meeting card v2)
  attendees: [
    { user_id: '@pierre:twake.app', name: 'Pierre Dupont' },
    { user_id: null, name: 'Carol' }
  ]
}

const MEETING = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2026-11-12T09:00:00Z',
  end: '2026-11-12T10:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: 'https://meet.twake.test/abc-defg-hij',
  url: 'https://twake.test/calendar/events/uid-1',
  attendees: [
    { userId: '@pierre:twake.app', name: 'Pierre Dupont' },
    { userId: null, name: 'Carol' }
  ]
}

/** Pierre announces a meeting, its key as given. */
const announced = (
  eventId: string,
  key: unknown,
  extra: Record<string, unknown> = {}
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM_ID,
    sender: PIERRE,
    type: EventType.RoomMessage,
    origin_server_ts: 1,
    content: { msgtype: 'm.text', body: BODY, [MEETING_KEY]: key },
    ...extra
  })

/** The messages of a room where these events arrived. */
async function read(
  ...events: MatrixEvent[]
): Promise<ReturnType<typeof readMessages>> {
  const room = makeRoom()
  await room.addLiveEvents(events, { addToState: false })
  return readMessages(room, ME)
}

describe('readMessages, a meeting of Twake Calendar', () => {
  it('reads the meeting the message carries, its text kept for the others', async () => {
    const [message] = await read(announced('$m', KEY))

    expect(message?.calendarEvent).toEqual(MEETING)
    expect(message?.text).toBe(BODY)
  })

  // Sent before the attendees were carried (D769, v1): still a card
  it('reads a meeting whose key lists no attendees as nobody listed', async () => {
    const { attendees: _attendees, ...v1 } = KEY

    const [message] = await read(announced('$v1', v1))

    expect(message?.calendarEvent).toEqual({ ...MEETING, attendees: [] })
  })

  it('reads no meeting in a message without the key', async () => {
    const [message] = await read(
      new MatrixEvent({
        event_id: '$plain',
        room_id: ROOM_ID,
        sender: PIERRE,
        type: EventType.RoomMessage,
        origin_server_ts: 1,
        content: { msgtype: 'm.text', body: BODY }
      })
    )

    expect(message?.calendarEvent).toBeUndefined()
    expect(message?.text).toBe(BODY)
  })

  it.each([
    ['a key that is no record', 'Sprint review'],
    ['a meeting without a title', { ...KEY, title: undefined }],
    ['a meeting whose start is no date', { ...KEY, start: 'soon' }],
    ['a meeting without an end', { ...KEY, end: null }],
    [
      'a meeting that ends before it starts',
      { ...KEY, start: '2026-11-12T10:00:00Z', end: '2026-11-12T09:00:00Z' }
    ]
  ])('leaves the text as it is for %s, with no meeting', async (_case, key) => {
    const [message] = await read(announced('$bad', key))

    expect(message?.calendarEvent).toBeUndefined()
    expect(message?.text).toBe(BODY)
    expect(message?.notice).toBeNull()
  })

  it('keeps the meeting but drops a link that is no web page', async () => {
    const [message] = await read(
      announced('$m', {
        ...KEY,
        video_conference_url: 'javascript:alert(1)',
        url: 'data:text/html,<b>hi</b>'
      })
    )

    expect(message?.calendarEvent).toEqual({
      ...MEETING,
      videoConferenceUrl: null,
      url: null
    })
  })

  it('cuts a title too long to read in a card', async () => {
    const title = 'Sprint review '.repeat(100)

    const [message] = await read(announced('$m', { ...KEY, title }))

    expect(message?.calendarEvent).toBeDefined()
    expect(message?.calendarEvent?.title.length).toBeGreaterThan(0)
    expect(message?.calendarEvent?.title.length).toBeLessThanOrEqual(200)
  })

  it('reads no meeting in a message that cannot be decrypted', async () => {
    const event = announced('$enc', KEY)
    jest.spyOn(event, 'isDecryptionFailure').mockReturnValue(true)
    jest
      .spyOn(event, 'decryptionFailureReason', 'get')
      .mockReturnValue(DecryptionFailureCode.MEGOLM_UNKNOWN_INBOUND_SESSION_ID)

    const [message] = await read(event)

    expect(message?.undecryptable).toBe('missing_keys')
    expect(message?.calendarEvent).toBeUndefined()
  })

  it('reads no meeting in a message deleted for everyone', async () => {
    const [message] = await read(
      announced('$gone', KEY, {
        unsigned: {
          redacted_because: {
            event_id: '$redaction',
            type: EventType.RoomRedaction,
            sender: PIERRE,
            origin_server_ts: 2,
            content: {},
            unsigned: {}
          }
        }
      })
    )

    expect(message?.notice).toBe('deleted')
    expect(message?.calendarEvent).toBeUndefined()
  })
})

describe('toForwardedContent, a meeting of Twake Calendar', () => {
  // Forwarded, the meeting is still the meeting: the copy shows the card
  it('keeps the meeting in the copy, and still drops our other marks', () => {
    expect(
      toForwardedContent({
        msgtype: 'm.text',
        body: BODY,
        [MEETING_KEY]: KEY,
        'app.twake.chat.call_thread': {},
        'app.twake.assistant.question': { id: 'q1' }
      })
    ).toEqual({
      msgtype: 'm.text',
      body: BODY,
      [MEETING_KEY]: KEY,
      'm.mentions': {},
      'app.twake.chat.forwarded': {}
    })
  })

  /*
   * Any member, with any client, writes the key: a key holding addresses
   * (attendees by e-mail, a field of its own) is forwarded as the meeting
   * Twake Chat reads, never as written: no address goes to the other room
   * (meeting card v2, D775: the key carries no address).
   */
  const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/

  it('forwards the meeting as read, never an address written by another client', () => {
    const written = {
      ...KEY,
      organizer_email: 'pierre@twake.app',
      attendees: [
        {
          user_id: '@pierre:twake.app',
          name: 'Pierre Dupont',
          email: 'pierre@twake.app'
        },
        { user_id: 'carol@twake.test', name: 'carol@twake.test' },
        { user_id: 'not an id', name: 'Dan <dan@twake.test>' },
        { email: 'erin@twake.test' }
      ]
    }

    const copy = toForwardedContent({
      msgtype: 'm.text',
      body: BODY,
      [MEETING_KEY]: written
    })

    expect(copy[MEETING_KEY]).toEqual({
      ...KEY,
      attendees: [
        { user_id: '@pierre:twake.app', name: 'Pierre Dupont' },
        { user_id: null, name: null },
        { user_id: null, name: null },
        { user_id: null, name: null }
      ]
    })
    expect(JSON.stringify(copy[MEETING_KEY])).not.toMatch(EMAIL)
  })

  it('copies nothing of a key that is no meeting, an address in it', () => {
    const copy = toForwardedContent({
      msgtype: 'm.text',
      body: BODY,
      [MEETING_KEY]: { title: 'Sprint review', email: 'pierre@twake.app' }
    })

    expect(copy[MEETING_KEY]).toBeUndefined()
    expect(JSON.stringify(copy)).not.toMatch(EMAIL)
  })
})
