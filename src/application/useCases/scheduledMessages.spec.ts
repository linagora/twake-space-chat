import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryScheduledMessages } from '@/test/fakes/InMemoryScheduledMessages'

import { makeScheduledMessages } from './scheduledMessages'

const ROOM = '!a:test'
const OTHER = '!b:test'
const SECRET = '!secret:test'
const NOW = Date.UTC(2026, 10, 20, 10, 0)
const HOUR = 3_600_000
const PIERRE = { userId: '@pierre:test', name: 'Pierre' }

const setup = (
  options: ConstructorParameters<typeof InMemoryScheduledMessages>[0] = {}
): {
  server: InMemoryScheduledMessages
  analytics: InMemoryAnalytics
  scheduled: ReturnType<typeof makeScheduledMessages>
} => {
  const server = new InMemoryScheduledMessages({
    encryptedRoomIds: [SECRET],
    ...options
  })
  const analytics = new InMemoryAnalytics()
  return {
    server,
    analytics,
    scheduled: makeScheduledMessages({ scheduledMessages: server, analytics })
  }
}

// Issue #1185, « Schedule message »: the homeserver keeps the message and
// sends it at its time (delayed events, MSC4140). `app.scheduled`.
describe('scheduling a message', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('schedules the text as typed, trimmed, for the moment chosen', async () => {
    const { server, scheduled } = setup()

    const result = await scheduled.scheduleMessage(
      ROOM,
      '  see you at nine  ',
      NOW + HOUR,
      { input: 'pointer' }
    )

    expect(result).toMatchObject({ ok: true })
    expect(server.scheduled).toEqual([
      expect.objectContaining({
        roomId: ROOM,
        text: 'see you at nine',
        sendAt: NOW + HOUR,
        replyToId: null
      })
    ])
  })

  it('carries what a message sent now would: the reply and the people the text still names', async () => {
    const { server, scheduled } = setup()

    await scheduled.scheduleMessage(ROOM, 'yes Pierre', NOW + HOUR, {
      input: 'keyboard',
      replyToId: '$question',
      mentions: [PIERRE, { userId: '@gone:test', name: 'Marie' }]
    })

    expect(server.scheduled[0]).toMatchObject({
      text: 'yes Pierre',
      replyToId: '$question',
      mentions: [PIERRE]
    })
  })

  it('schedules nothing for an empty text', async () => {
    const { server, scheduled } = setup()

    const result = await scheduled.scheduleMessage(ROOM, '   ', NOW + HOUR, {
      input: 'pointer'
    })

    expect(result).toEqual({ ok: false, error: 'empty_message' })
    expect(server.scheduled).toEqual([])
  })

  it.each([
    ['the present moment', NOW],
    ['a past moment', NOW - HOUR]
  ])('refuses %s: only the future can be scheduled', async (_name, sendAt) => {
    const { server, scheduled } = setup()

    const result = await scheduled.scheduleMessage(ROOM, 'late', sendAt, {
      input: 'pointer'
    })

    expect(result).toEqual({ ok: false, error: 'not_in_future' })
    expect(server.scheduled).toEqual([])
  })

  it('never schedules in an encrypted room: a delayed event would go in the clear', async () => {
    const { server, scheduled } = setup()

    const result = await scheduled.scheduleMessage(
      SECRET,
      'secret',
      NOW + HOUR,
      { input: 'pointer' }
    )

    expect(result).toEqual({ ok: false, error: 'encrypted_room' })
    expect(server.scheduled).toEqual([])
  })

  it('says the longest delay the server allows when it refuses a moment too far', async () => {
    const { server, scheduled } = setup({ maxDelayMs: 24 * HOUR })

    const result = await scheduled.scheduleMessage(
      ROOM,
      'next month',
      NOW + 30 * 24 * HOUR,
      { input: 'pointer' }
    )

    expect(result).toEqual({
      ok: false,
      error: 'delay_too_long',
      maxDelayMs: 24 * HOUR
    })
    expect(server.scheduled).toEqual([])
  })

  it('reports the 100 scheduled messages of the server as too many', async () => {
    const { server, scheduled } = setup()
    server.failSchedulingWith('too_many')

    const result = await scheduled.scheduleMessage(ROOM, 'one more', NOW + 1, {
      input: 'pointer'
    })

    expect(result).toEqual({ ok: false, error: 'too_many' })
  })

  it('says whether the homeserver can schedule', async () => {
    expect(await setup().scheduled.canSchedule()).toBe(true)
    expect(await setup({ isSupported: false }).scheduled.canSchedule()).toBe(
      false
    )
  })

  it('tracks the schedule without the words of the message', async () => {
    const { analytics, scheduled } = setup()

    await scheduled.scheduleMessage(ROOM, 'a private thought', NOW + HOUR, {
      input: 'pointer'
    })

    expect(analytics.events).toEqual([
      expect.objectContaining({
        name: 'message_scheduled',
        roomId: ROOM,
        input: 'pointer'
      })
    ])
    expect(JSON.stringify(analytics.events)).not.toContain('private')
  })

  it('tracks a schedule the server refused, with its reason', async () => {
    const { analytics, server, scheduled } = setup()
    server.failSchedulingWith('request_failed')

    await scheduled.scheduleMessage(ROOM, 'hello', NOW + HOUR, {
      input: 'pointer'
    })

    expect(analytics.events).toContainEqual(
      expect.objectContaining({
        name: 'message_schedule_failed',
        roomId: ROOM,
        errorCode: 'request_failed'
      })
    )
    expect(analytics.events).not.toContainEqual(
      expect.objectContaining({ name: 'message_scheduled' })
    )
  })
})

describe('the scheduled messages of a room', () => {
  const seedThree = (server: InMemoryScheduledMessages): void => {
    const base = { replyToId: null, mentions: [] }
    server.seed({ ...base, roomId: ROOM, text: 'last', sendAt: NOW + 3 * HOUR })
    server.seed({ ...base, roomId: OTHER, text: 'elsewhere', sendAt: NOW + 2 })
    server.seed({ ...base, roomId: ROOM, text: 'first', sendAt: NOW + HOUR })
  }

  it('lists those of the room alone, the next to go first', async () => {
    const { server, scheduled } = setup()
    seedThree(server)

    const list = await scheduled.fetchScheduledMessages(ROOM)

    expect(list.map(message => message.text)).toEqual(['first', 'last'])
  })

  it('lists nothing for a room without any', async () => {
    const { server, scheduled } = setup()
    seedThree(server)

    expect(await scheduled.fetchScheduledMessages('!empty:test')).toEqual([])
  })

  it('reads the server every time: a message scheduled elsewhere meanwhile shows', async () => {
    const { server, scheduled } = setup()
    expect(await scheduled.fetchScheduledMessages(ROOM)).toEqual([])

    seedThree(server)

    expect(await scheduled.fetchScheduledMessages(ROOM)).toHaveLength(2)
  })

  // Encryption turned on after the schedule: the message would go out in
  // the clear at its time, so the sender must still see it and cancel it
  it('lists and cancels a message scheduled before its room was encrypted, and schedules no other there', async () => {
    const { server, scheduled } = setup()
    const id = server.seed({
      roomId: SECRET,
      text: 'written in the clear',
      sendAt: NOW + HOUR,
      replyToId: null,
      mentions: []
    })

    const [held] = await scheduled.fetchScheduledMessages(SECRET)
    expect(held).toMatchObject({ id, text: 'written in the clear' })
    expect(
      await scheduled.scheduleMessage(SECRET, 'another', Date.now() + HOUR, {
        input: 'pointer'
      })
    ).toEqual({ ok: false, error: 'encrypted_room' })
    expect(
      await scheduled.cancelScheduledMessage({ id, roomId: SECRET }, 'pointer')
    ).toEqual({ ok: true })

    expect(await scheduled.fetchScheduledMessages(SECRET)).toEqual([])
    expect(server.cancelled).toEqual([id])
    expect(server.delivered).toEqual([])
  })
})
