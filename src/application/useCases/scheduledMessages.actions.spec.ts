import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type ScheduledMessage } from '@/domain/scheduledMessage'
import { InMemoryScheduledMessages } from '@/test/fakes/InMemoryScheduledMessages'

import { makeScheduledMessages } from './scheduledMessages'

const ROOM = '!a:test'
const NOW = Date.UTC(2026, 10, 20, 10, 0)
const HOUR = 3_600_000
const PIERRE = { userId: '@pierre:test', name: 'Pierre' }

const setup = (): {
  server: InMemoryScheduledMessages
  analytics: InMemoryAnalytics
  scheduled: ReturnType<typeof makeScheduledMessages>
  /** A message of the room, due in an hour, a reply that names Pierre. */
  message: ScheduledMessage
} => {
  const server = new InMemoryScheduledMessages({ maxDelayMs: 24 * HOUR })
  const analytics = new InMemoryAnalytics()
  const message: ScheduledMessage = {
    id: 'delay-old',
    roomId: ROOM,
    text: 'ready Pierre?',
    sendAt: NOW + HOUR,
    replyToId: '$question',
    mentions: [PIERRE]
  }
  server.seed(message)
  return {
    server,
    analytics,
    message,
    scheduled: makeScheduledMessages({ scheduledMessages: server, analytics })
  }
}

const names = (analytics: InMemoryAnalytics): string[] =>
  analytics.events.map(event => event.name)

// Issue #1185: what the sender does to a message before it goes. The server
// edits nothing in place (MSC4140): a new text or a new time is a new
// scheduled message, then the old one cancelled, in that order, so that a
// failure never loses the message.
describe('acting on a scheduled message', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('cancels it: it is no longer scheduled, and never sent', async () => {
    const { server, scheduled, message, analytics } = setup()

    const result = await scheduled.cancelScheduledMessage(message, 'pointer')

    expect(result).toEqual({ ok: true })
    expect(server.scheduled).toEqual([])
    expect(server.delivered).toEqual([])
    expect(analytics.events).toEqual([
      { name: 'scheduled_message_cancelled', roomId: ROOM, input: 'pointer' }
    ])
  })

  it('sends it now: delivered, and off the list', async () => {
    const { server, scheduled, message, analytics } = setup()

    const result = await scheduled.sendScheduledMessageNow(message, 'keyboard')

    expect(result).toEqual({ ok: true })
    expect(server.scheduled).toEqual([])
    expect(server.delivered.map(sent => sent.text)).toEqual(['ready Pierre?'])
    expect(analytics.events).toEqual([
      { name: 'scheduled_message_sent_now', roomId: ROOM, input: 'keyboard' }
    ])
  })

  it.each(['cancelScheduledMessage', 'sendScheduledMessageNow'] as const)(
    'reports a failure of %s, the message still scheduled, and tracks no success',
    async action => {
      const { server, scheduled, message, analytics } = setup()
      server.failUpdatingWith('request_failed')

      const result = await scheduled[action](message, 'pointer')

      expect(result).toEqual({ ok: false, error: 'request_failed' })
      expect(server.scheduled).toHaveLength(1)
      expect(names(analytics)).not.toContain('scheduled_message_cancelled')
      expect(names(analytics)).not.toContain('scheduled_message_sent_now')
    }
  )

  it('changes the time: same words, same reply, same people, at the new moment, once', async () => {
    const { server, scheduled, message, analytics } = setup()

    const result = await scheduled.rescheduleMessage(
      message,
      NOW + 5 * HOUR,
      'pointer'
    )

    expect(result).toMatchObject({ ok: true })
    expect(server.scheduled).toEqual([
      expect.objectContaining({
        roomId: ROOM,
        text: 'ready Pierre?',
        sendAt: NOW + 5 * HOUR,
        replyToId: '$question',
        mentions: [PIERRE]
      })
    ])
    expect(server.cancelled).toEqual(['delay-old'])
    expect(server.delivered).toEqual([])
    expect(analytics.events).toEqual([
      { name: 'scheduled_message_rescheduled', roomId: ROOM, input: 'pointer' }
    ])
  })

  it('keeps the old time when the server refuses the new one', async () => {
    const { server, scheduled, message, analytics } = setup()

    const result = await scheduled.rescheduleMessage(
      message,
      NOW + 48 * HOUR,
      'pointer'
    )

    expect(result).toEqual({
      ok: false,
      error: 'delay_too_long',
      maxDelayMs: 24 * HOUR
    })
    expect(server.scheduled).toEqual([message])
    expect(server.cancelled).toEqual([])
    expect(names(analytics)).not.toContain('scheduled_message_rescheduled')
  })

  it('refuses a new time that is not in the future, the message untouched', async () => {
    const { server, scheduled, message } = setup()

    const result = await scheduled.rescheduleMessage(message, NOW, 'pointer')

    expect(result).toEqual({ ok: false, error: 'not_in_future' })
    expect(server.scheduled).toEqual([message])
  })

  it('edits the words: the new text at the same moment, the same reply, once', async () => {
    const { server, scheduled, message, analytics } = setup()

    const result = await scheduled.editScheduledMessage(
      message,
      '  ready at last?  ',
      'pointer'
    )

    expect(result).toMatchObject({ ok: true })
    expect(server.scheduled).toEqual([
      expect.objectContaining({
        roomId: ROOM,
        text: 'ready at last?',
        sendAt: NOW + HOUR,
        replyToId: '$question'
      })
    ])
    expect(server.cancelled).toEqual(['delay-old'])
    expect(analytics.events).toEqual([
      { name: 'scheduled_message_edited', roomId: ROOM, input: 'pointer' }
    ])
    expect(JSON.stringify(analytics.events)).not.toContain('ready')
  })

  it('no longer notifies someone the edited words do not name', async () => {
    const { server, scheduled, message } = setup()

    await scheduled.editScheduledMessage(message, 'ready, everyone?', 'pointer')

    expect(server.scheduled[0]?.mentions).toEqual([])
  })

  it('keeps the old words when the new ones cannot be scheduled', async () => {
    const { server, scheduled, message, analytics } = setup()
    server.failSchedulingWith('too_many')

    const result = await scheduled.editScheduledMessage(
      message,
      'new words',
      'pointer'
    )

    expect(result).toEqual({ ok: false, error: 'too_many' })
    expect(server.scheduled).toEqual([message])
    expect(server.cancelled).toEqual([])
    expect(names(analytics)).not.toContain('scheduled_message_edited')
  })

  it('refuses to edit into nothing, the message untouched', async () => {
    const { server, scheduled, message } = setup()

    const result = await scheduled.editScheduledMessage(
      message,
      '  ',
      'pointer'
    )

    expect(result).toEqual({ ok: false, error: 'empty_message' })
    expect(server.scheduled).toEqual([message])
  })
})
