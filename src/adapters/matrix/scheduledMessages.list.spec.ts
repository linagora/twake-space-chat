import {
  ENCRYPTED_ROOM_ID,
  makeDelayedRepository,
  ROOM_ID,
  startDelayedHomeserver,
  type DelayedHomeserver,
  type DelayedHomeserverOptions
} from '@/test/delayedHomeserver'

const HOUR = 3_600_000
const SINCE = Date.UTC(2026, 10, 20, 10, 0)

/** A scheduled text message as Synapse 1.162 lists it. */
const delayed = (
  id: string,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> => ({
  delay_id: id,
  room_id: ROOM_ID,
  type: 'm.room.message',
  delay_ms: HOUR,
  delayed_since_ts: SINCE,
  content: { msgtype: 'm.text', body: `text of ${id}` },
  ...overrides
})

// Issue #1185: the list of the scheduled messages is the server's
// (`GET …/delayed_events`, MSC4140): every room of the account in one
// answer, and the delayed events of the calls (MatrixRTC) among them.
describe('MatrixChatRepository.scheduledMessages, the list and its actions', () => {
  let homeserver: DelayedHomeserver

  const start = async (
    options: DelayedHomeserverOptions = {}
  ): Promise<ReturnType<typeof makeDelayedRepository>['scheduledMessages']> => {
    homeserver = await startDelayedHomeserver(options)
    return makeDelayedRepository(homeserver).scheduledMessages
  }

  afterEach(async () => {
    await homeserver.close()
  })

  it('reads the messages from the server, as Synapse answers', async () => {
    const port = await start({
      list: {
        delayed_events: [
          delayed('delay-1'),
          delayed('delay-2', {
            room_id: '!other:twake.app',
            delay_ms: 2 * HOUR
          })
        ]
      }
    })

    expect(await port.fetchScheduledMessages()).toEqual([
      expect.objectContaining({
        id: 'delay-1',
        roomId: ROOM_ID,
        text: 'text of delay-1',
        sendAt: SINCE + HOUR,
        replyToId: null
      }),
      expect.objectContaining({
        id: 'delay-2',
        roomId: '!other:twake.app',
        sendAt: SINCE + 2 * HOUR
      })
    ])
    expect(homeserver.requests.at(-1)?.auth).toBe('Bearer syt_token')
  })

  it('reads them under the names of the SDK and of the former MSC too', async () => {
    const port = await start({
      list: {
        scheduled: [
          {
            delay_id: 'delay-9',
            room_id: ROOM_ID,
            type: 'm.room.message',
            delay: HOUR,
            running_since: SINCE,
            content: { msgtype: 'm.text', body: 'older server' }
          }
        ]
      }
    })

    expect(await port.fetchScheduledMessages()).toEqual([
      expect.objectContaining({
        id: 'delay-9',
        text: 'older server',
        sendAt: SINCE + HOUR
      })
    ])
  })

  it('reads the message answered and the people named', async () => {
    const port = await start({
      list: {
        delayed_events: [
          delayed('delay-1', {
            content: {
              msgtype: 'm.text',
              body: 'yes Bob',
              'm.mentions': { user_ids: ['@bob:twake.app'] },
              'm.relates_to': { 'm.in_reply_to': { event_id: '$question' } }
            }
          })
        ]
      }
    })

    const [message] = await port.fetchScheduledMessages()

    expect(message?.replyToId).toBe('$question')
    expect(message?.mentions.map(mention => mention.userId)).toEqual([
      '@bob:twake.app'
    ])
  })

  it('reads a message back so that scheduling it again sends the same content', async () => {
    // Changing the time is a new delayed event: nothing may be lost on the way
    const options: DelayedHomeserverOptions = {}
    const port = await start(options)
    const later = Date.now() + HOUR
    await port.saveScheduledMessage(ROOM_ID, '**ready** Bob?', later, {
      replyToId: '$question',
      mentions: [{ userId: '@bob:twake.app', name: 'Bob' }]
    })
    options.list = {
      delayed_events: [
        delayed('delay-1', { content: homeserver.sends()[0]?.body })
      ]
    }

    const [read] = await port.fetchScheduledMessages()
    if (!read) throw new Error('Nothing read back')
    await port.saveScheduledMessage(read.roomId, read.text, later + HOUR, {
      replyToId: read.replyToId,
      mentions: read.mentions
    })

    const [first, again] = homeserver.sends()
    expect(homeserver.sends()).toHaveLength(2)
    expect(again?.body).toEqual(first?.body)
  })

  it('leaves out the delayed events of the calls and anything that is no message', async () => {
    const port = await start({
      list: {
        delayed_events: [
          delayed('call-leave', {
            type: 'org.matrix.msc3401.call.member',
            state_key: '_@me:twake.app_DEVICE',
            content: {}
          }),
          delayed('state-named-message', { state_key: '' }),
          delayed('reaction', {
            type: 'm.reaction',
            content: { 'm.relates_to': { rel_type: 'm.annotation', key: '👍' } }
          }),
          delayed('delay-1')
        ]
      }
    })

    const list = await port.fetchScheduledMessages()

    expect(list.map(message => message.id)).toEqual(['delay-1'])
  })

  it('lists nothing when the server holds nothing', async () => {
    const port = await start({ list: { delayed_events: [] } })

    expect(await port.fetchScheduledMessages()).toEqual([])
  })

  it('asks the server at every read, and keeps nothing on the device', async () => {
    const port = await start({ list: { delayed_events: [delayed('delay-1')] } })
    const reads = (): number =>
      homeserver.requests.filter(
        request =>
          request.method === 'GET' && request.path.endsWith('/delayed_events')
      ).length

    await port.fetchScheduledMessages()
    await port.fetchScheduledMessages()

    expect(reads()).toBe(2)
  })

  it('cancels a scheduled message at the server', async () => {
    const port = await start()

    expect(await port.cancelScheduledMessage('delay-1')).toEqual({ ok: true })
    expect(homeserver.updates()).toEqual(['delay-1/cancel'])
  })

  it('asks the server to send a scheduled message now', async () => {
    const port = await start()

    expect(await port.sendScheduledMessageNow('delay-1')).toEqual({ ok: true })
    expect(homeserver.updates()).toEqual(['delay-1/send'])
  })

  it.each(['cancelScheduledMessage', 'sendScheduledMessageNow'] as const)(
    'reports a message the server no longer holds (%s)',
    async action => {
      const port = await start({
        update: { status: 404, body: { errcode: 'M_NOT_FOUND', error: 'Gone' } }
      })

      expect(await port[action]('delay-1')).toEqual({
        ok: false,
        error: 'not_found'
      })
    }
  )

  it.each(['cancelScheduledMessage', 'sendScheduledMessageNow'] as const)(
    'reports any other refusal as a failed request (%s)',
    async action => {
      const port = await start({
        update: { status: 403, body: { errcode: 'M_FORBIDDEN', error: 'No' } }
      })

      expect(await port[action]('delay-1')).toEqual({
        ok: false,
        error: 'request_failed'
      })
    }
  )

  // Encryption turned on after the schedule: the server still holds the
  // message, in the clear. The sender must see it to take it back
  it('lists and cancels a message scheduled in a room that is encrypted by now', async () => {
    const port = await start({
      list: {
        delayed_events: [delayed('delay-1', { room_id: ENCRYPTED_ROOM_ID })]
      }
    })

    expect(await port.fetchScheduledMessages()).toEqual([
      expect.objectContaining({
        id: 'delay-1',
        roomId: ENCRYPTED_ROOM_ID,
        text: 'text of delay-1'
      })
    ])
    expect(await port.cancelScheduledMessage('delay-1')).toEqual({ ok: true })
    expect(homeserver.updates()).toEqual(['delay-1/cancel'])
  })
})
