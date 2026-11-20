import {
  ENCRYPTED_ROOM_ID,
  makeDelayedRepository,
  ROOM_ID,
  startDelayedHomeserver,
  type DelayedHomeserver,
  type DelayedHomeserverOptions
} from '@/test/delayedHomeserver'

const HOUR = 3_600_000
const BOB = { userId: '@bob:twake.app', name: 'Bob' }

// Issue #1185, « Schedule message »: a delayed `m.room.message` (MSC4140,
// unstable prefix) the homeserver sends at its time. The port is
// `MatrixChatRepository.scheduledMessages`.
describe('MatrixChatRepository.scheduledMessages, scheduling', () => {
  let homeserver: DelayedHomeserver

  const start = async (
    options: DelayedHomeserverOptions = {}
  ): Promise<ReturnType<typeof makeDelayedRepository>> => {
    homeserver = await startDelayedHomeserver(options)
    return makeDelayedRepository(homeserver)
  }

  afterEach(async () => {
    await homeserver.close()
  })

  it('says a homeserver that advertises delayed events can schedule', async () => {
    const repository = await start()

    expect(await repository.scheduledMessages.fetchCanSchedule()).toBe(true)
  })

  it('says a homeserver without them cannot, and sends it nothing', async () => {
    const repository = await start({ isSupported: false })

    expect(await repository.scheduledMessages.fetchCanSchedule()).toBe(false)
    expect(
      await repository.scheduledMessages.saveScheduledMessage(
        ROOM_ID,
        'later',
        Date.now() + HOUR
      )
    ).toEqual({ ok: false, error: 'unsupported' })
    expect(homeserver.sends()).toEqual([])
  })

  it('sends a delayed m.room.message whose delay ends at the moment chosen', async () => {
    const repository = await start()
    const sendAt = Date.now() + HOUR

    const result = await repository.scheduledMessages.saveScheduledMessage(
      ROOM_ID,
      'see you at nine',
      sendAt
    )

    expect(result).toEqual({ ok: true, id: 'delay-1' })
    const [sent] = homeserver.sends()
    expect(homeserver.sends()).toHaveLength(1)
    expect(sent?.path).toContain(`/rooms/${ROOM_ID}/send/m.room.message/`)
    expect(sent?.auth).toBe('Bearer syt_token')
    expect(sent?.body).toMatchObject({
      msgtype: 'm.text',
      body: 'see you at nine'
    })
    const delay = Number(sent?.query['org.matrix.msc4140.delay'])
    expect(delay).toBeGreaterThan(HOUR - 10_000)
    expect(delay).toBeLessThanOrEqual(HOUR)
  })

  it('carries the content a message sent now would have: formatting, people named, reply', async () => {
    const repository = await start()
    const text = '**ready** Bob?'
    const options = { replyToId: '$question', mentions: [BOB] }

    await repository.messageSender.saveMessage(ROOM_ID, text, options)
    await repository.scheduledMessages.saveScheduledMessage(
      ROOM_ID,
      text,
      Date.now() + HOUR,
      options
    )

    const [now, later] = homeserver.sends()
    expect(homeserver.sends()).toHaveLength(2)
    expect(now?.query).not.toHaveProperty(['org.matrix.msc4140.delay'])
    // The array form: jest reads the dots of a string as a path
    expect(later?.query).toHaveProperty(['org.matrix.msc4140.delay'])
    expect(later?.body).toEqual(now?.body)
    expect(later?.body).toMatchObject({
      format: 'org.matrix.custom.html',
      formatted_body: expect.stringContaining(
        '<strong>ready</strong>'
      ) as string,
      'm.mentions': { user_ids: [BOB.userId] },
      'm.relates_to': { 'm.in_reply_to': { event_id: '$question' } }
    })
  })

  it('never sends to an encrypted room: the SDK would send a delayed event in the clear', async () => {
    const repository = await start()

    const result = await repository.scheduledMessages.saveScheduledMessage(
      ENCRYPTED_ROOM_ID,
      'secret',
      Date.now() + HOUR
    )

    expect(result).toEqual({ ok: false, error: 'encrypted_room' })
    expect(homeserver.sends()).toEqual([])
  })

  it.each([
    [
      'the former error of MSC4140, with the longest delay',
      {
        errcode: 'M_UNKNOWN',
        'org.matrix.msc4140.errcode': 'M_MAX_DELAY_EXCEEDED',
        'org.matrix.msc4140.max_delay': 24 * HOUR
      },
      { ok: false, error: 'delay_too_long', maxDelayMs: 24 * HOUR }
    ],
    [
      'the error of Synapse',
      {
        errcode: 'ORG.MATRIX.MSC4140_DELAY_TOO_LARGE',
        error: 'The requested delay exceeds the allowed maximum'
      },
      { ok: false, error: 'delay_too_long' }
    ],
    [
      'the error of the accepted MSC',
      { errcode: 'M_DELAY_TOO_LARGE', error: 'Too large' },
      { ok: false, error: 'delay_too_long' }
    ]
  ])('reports a delay too long: %s', async (_name, body, expected) => {
    const repository = await start({ send: { status: 400, body } })

    const result = await repository.scheduledMessages.saveScheduledMessage(
      ROOM_ID,
      'next year',
      Date.now() + 365 * 24 * HOUR
    )

    expect(result).toEqual(expected)
  })

  it('reports the cap of scheduled messages of the server as too many', async () => {
    const repository = await start({
      send: {
        status: 429,
        body: {
          errcode: 'M_LIMIT_EXCEEDED',
          error: 'The maximum number of delayed events has been reached.'
        }
      }
    })

    const result = await repository.scheduledMessages.saveScheduledMessage(
      ROOM_ID,
      'one more',
      Date.now() + HOUR
    )

    expect(result).toEqual({ ok: false, error: 'too_many' })
  })

  it('reports any other refusal as a failed request', async () => {
    const repository = await start({
      send: { status: 403, body: { errcode: 'M_FORBIDDEN', error: 'No' } }
    })

    const result = await repository.scheduledMessages.saveScheduledMessage(
      ROOM_ID,
      'hello',
      Date.now() + HOUR
    )

    expect(result).toEqual({ ok: false, error: 'request_failed' })
  })

  it('keeps nothing as « not sent » in the room when the schedule is refused', async () => {
    const repository = await start({
      send: { status: 403, body: { errcode: 'M_FORBIDDEN', error: 'No' } }
    })

    await repository.scheduledMessages.saveScheduledMessage(
      ROOM_ID,
      'hello',
      Date.now() + HOUR
    )

    expect(await repository.timelines.fetchRoomMessages(ROOM_ID)).toEqual([])
  })
})
