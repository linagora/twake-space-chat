import { ConnectionError, HTTPError, MatrixError } from 'matrix-js-sdk'

import { type DiagnosticCause } from '@/application/ports/Diagnostics'

import { quietLogger, setSdkErrorSink, setSdkWarnSink } from './quietLogger'

// What a send that failed leaves in the log of the SDK: the message, the URL
// and the data carry room ids and text, none of it may leave
const SECRET = '!secretroom:hs.test'
const forbidden = (): MatrixError =>
  new MatrixError(
    { errcode: 'M_FORBIDDEN', error: `You may not post in ${SECRET}` },
    403,
    `https://hs.test/_matrix/client/v3/rooms/${SECRET}/send/m.room.message/txn1`
  )

describe('quietLogger', () => {
  it('keeps warnings and errors, drops the rest, children included', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const error = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)
    const debug = jest
      .spyOn(console, 'debug')
      .mockImplementation(() => undefined)
    const child = quietLogger.getChild('crypto')

    child.debug('!room:hs')
    child.info('x')
    child.warn('w')
    child.error('e')

    expect(debug).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith('w')
    expect(error).toHaveBeenCalledWith('e')
    jest.restoreAllMocks()
  })

  // Issue #738: a warning is the trail of the error that follows. Its text
  // goes to the page, never the ids and data of the other arguments.
  describe('warnings go to the warn sink (issue #738)', () => {
    let sink: jest.Mock<undefined, [string]>
    let warn: jest.SpyInstance
    beforeEach(() => {
      warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
      sink = jest.fn<undefined, [string]>()
      setSdkWarnSink(sink)
    })
    afterEach(() => {
      setSdkWarnSink(() => undefined)
      jest.restoreAllMocks()
    })

    it('hands the first text alone to the sink, not the data after it', () => {
      quietLogger.warn('text', { id: '@a:b' })

      expect(sink).toHaveBeenCalledTimes(1)
      expect(sink).toHaveBeenCalledWith('text')
    })

    it('cuts a text of more than 200 characters', () => {
      quietLogger.warn('x'.repeat(500))

      expect(sink).toHaveBeenCalledWith('x'.repeat(200))
    })

    it('hands nothing when the first argument is no text', () => {
      quietLogger.warn({ id: '@a:b' }, 'text')
      quietLogger.warn(new Error('boom'))
      quietLogger.warn()

      expect(sink).not.toHaveBeenCalled()
    })

    it('still gives the console every argument', () => {
      const data = { id: '@a:b' }

      quietLogger.warn('text', data, 3)

      expect(warn).toHaveBeenCalledWith('text', data, 3)
    })
  })

  describe('reports to the diagnostics sink (issue #1101)', () => {
    afterEach(() => {
      setSdkErrorSink(() => undefined)
      jest.restoreAllMocks()
    })

    it('does not report the harmless "unknown room" log of the SDK, but still logs it', () => {
      const error = jest
        .spyOn(console, 'error')
        .mockImplementation(() => undefined)
      const sink = jest.fn<undefined, [string, DiagnosticCause?]>()
      setSdkErrorSink(sink)

      quietLogger.error('Got room state event for unknown room !x:y')

      expect(sink).not.toHaveBeenCalled()
      expect(error).toHaveBeenCalledWith(
        'Got room state event for unknown room !x:y'
      )
    })

    it('still reports any other error of the SDK', () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined)
      const sink = jest.fn<undefined, [string, DiagnosticCause?]>()
      setSdkErrorSink(sink)

      quietLogger.error('Failed to decrypt event')

      expect(sink).toHaveBeenCalledWith('Failed to decrypt event')
    })
  })
  describe('carries the safe cause of a failure to the sink (Sentry « Error sending event »)', () => {
    let sink: jest.Mock<undefined, [string, DiagnosticCause?]>
    beforeEach(() => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined)
      sink = jest.fn<undefined, [string, DiagnosticCause?]>()
      setSdkErrorSink(sink)
    })
    afterEach(() => {
      setSdkErrorSink(() => undefined)
      jest.restoreAllMocks()
    })

    it('gives the errcode, the HTTP status and the class of a MatrixError', () => {
      quietLogger.error('Error sending event', forbidden())

      expect(sink).toHaveBeenCalledWith('Error sending event', {
        errcode: 'M_FORBIDDEN',
        httpStatus: 403,
        errorClass: 'MatrixError',
        eventType: 'm.room.message'
      })
    })

    it('tells a rate limit from a refusal', () => {
      quietLogger.error(
        'Error sending event',
        new MatrixError({ errcode: 'M_LIMIT_EXCEEDED' }, 429)
      )

      expect(sink.mock.calls[0]?.[1]).toMatchObject({
        errcode: 'M_LIMIT_EXCEEDED',
        httpStatus: 429
      })
    })

    it('gives the status and the class of an HTTP error without errcode', () => {
      quietLogger.error(
        'Error sending event',
        new HTTPError('bad gateway', 502)
      )

      expect(sink).toHaveBeenCalledWith('Error sending event', {
        httpStatus: 502,
        errorClass: 'HTTPError'
      })
    })

    it('gives only the class of a ConnectionError (CORS, timeout, offline)', () => {
      quietLogger.error(
        'Error sending event',
        new ConnectionError('fetch failed')
      )

      expect(sink).toHaveBeenCalledWith('Error sending event', {
        errorClass: 'ConnectionError'
      })
    })

    it('finds a ConnectionError among later arguments', () => {
      quietLogger.error(
        'Error sending event',
        'txn1',
        new ConnectionError('fetch failed')
      )

      expect(sink.mock.calls[0]?.[1]).toEqual({ errorClass: 'ConnectionError' })
    })

    it('leaves out the message and the underlying cause of a ConnectionError', () => {
      const underlying = new TypeError(
        `Failed to fetch https://hs.test/_matrix/client/v3/rooms/${SECRET}/send`
      )
      quietLogger.error(
        'Error sending event',
        new ConnectionError(`request failed at ${SECRET}`, underlying)
      )

      const cause = sink.mock.calls[0]?.[1] as Record<string, unknown>
      expect(cause).toEqual({ errorClass: 'ConnectionError' })
      expect(cause).not.toHaveProperty('errcode')
      expect(cause).not.toHaveProperty('httpStatus')
      expect(JSON.stringify(sink.mock.calls)).not.toContain(SECRET)
      expect(JSON.stringify(sink.mock.calls)).not.toContain('hs.test')
    })

    it('leaves out the message, the URL and the data of the error', () => {
      quietLogger.error('Error sending event', forbidden())

      expect(JSON.stringify(sink.mock.calls)).not.toContain(SECRET)
      expect(JSON.stringify(sink.mock.calls)).not.toContain('hs.test')
      expect(JSON.stringify(sink.mock.calls)).not.toContain('may not post')
    })

    it('drops an errcode that does not look like one, since the server writes it', () => {
      quietLogger.error(
        'Error sending event',
        new MatrixError({ errcode: `oops for ${SECRET}` }, 500)
      )

      const cause = sink.mock.calls[0]?.[1] as Record<string, unknown>
      expect(cause).toMatchObject({ httpStatus: 500 })
      expect(cause).not.toHaveProperty('errcode')
      expect(JSON.stringify(cause)).not.toContain(SECRET)
    })

    it('drops an errcode longer than 64 characters, since a server could mint endless fingerprints', () => {
      quietLogger.error(
        'Error sending event',
        new MatrixError({ errcode: `M_${'A'.repeat(63)}` }, 500)
      )

      expect(sink).toHaveBeenCalledWith('Error sending event', {
        httpStatus: 500,
        errorClass: 'MatrixError'
      })
    })

    it('keeps an errcode of exactly 64 characters', () => {
      const errcode = `M_${'A'.repeat(62)}`
      quietLogger.error(
        'Error sending event',
        new MatrixError({ errcode }, 500)
      )

      expect(sink).toHaveBeenCalledWith('Error sending event', {
        errcode,
        httpStatus: 500,
        errorClass: 'MatrixError'
      })
    })

    it('gives no cause when the later arguments are not errors', () => {
      quietLogger.error('Error sending event', { event_id: '$e', body: 'hi' })
      quietLogger.error('Failed to decrypt event')

      expect(sink.mock.calls[0]?.[1]).toBeUndefined()
      expect(sink.mock.calls[1]?.[1]).toBeUndefined()
    })

    it('still logs the whole error to the console', () => {
      const error = forbidden()
      quietLogger.error('Error sending event', error)

      expect(console.error).toHaveBeenCalledWith('Error sending event', error)
    })
  })

  // Sentry ng #363: « Error sending event », M_FORBIDDEN, 403, and nothing
  // said which send was refused. The URL of the error says it: only the kind
  // of event leaves, never the URL (D40).
  describe('says which kind of send the server refused (Sentry « Error sending event » #363)', () => {
    let sink: jest.Mock<undefined, [string, DiagnosticCause?]>
    beforeEach(() => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined)
      sink = jest.fn<undefined, [string, DiagnosticCause?]>()
      setSdkErrorSink(sink)
    })
    afterEach(() => {
      setSdkErrorSink(() => undefined)
      jest.restoreAllMocks()
    })

    const CLIENT = 'https://hs.test/_matrix/client'
    const ROOM = encodeURIComponent(SECRET)
    const EVENT = encodeURIComponent('$secretevent:hs.test')
    const REFUSAL = {
      errcode: 'M_FORBIDDEN',
      httpStatus: 403,
      errorClass: 'MatrixError'
    }
    const send = (eventType: string): string =>
      `${CLIENT}/v3/rooms/${ROOM}/send/${eventType}/txn1`

    /** The cause the sink gets for a refusal of the request to `url`. */
    const causeFor = (url?: string): unknown => {
      sink.mockClear()
      quietLogger.error(
        'Error sending event',
        new MatrixError(
          { errcode: 'M_FORBIDDEN', error: `You may not post in ${SECRET}` },
          403,
          url
        )
      )
      expect(sink).toHaveBeenCalledTimes(1)
      return sink.mock.calls[0]?.[1]
    }

    it.each([
      'm.room.message',
      'm.reaction',
      'm.room.encrypted',
      'org.matrix.msc4075.rtc.notification',
      'org.matrix.msc3381.poll.response',
      'm.call.sdp_stream_metadata_changed',
      'app.twake.chat.call-thread2'
    ])('names the event type of a refused send: %s', eventType => {
      expect(causeFor(send(eventType))).toEqual({ ...REFUSAL, eventType })
    })

    it.each([
      ['an unstable prefix', `${CLIENT}/unstable/rooms/${ROOM}`],
      [
        'an unstable prefix named by its MSC',
        `${CLIENT}/unstable/org.matrix.msc4140/rooms/${ROOM}`
      ],
      [
        'a homeserver served under a path',
        `https://hs.test/matrix/_matrix/client/v3/rooms/${ROOM}`
      ]
    ])('names the event type of a send through %s', (_where, base) => {
      expect(causeFor(`${base}/send/m.reaction/txn1`)).toEqual({
        ...REFUSAL,
        eventType: 'm.reaction'
      })
    })

    it('decodes the event type written in the URL', () => {
      expect(causeFor(send('m%2Ereaction'))).toEqual({
        ...REFUSAL,
        eventType: 'm.reaction'
      })
    })

    it('keeps nothing of the query string', () => {
      const url = `${send('m.room.message')}?org.matrix.msc4140.delay=5000&user_id=%40alice%3Ahs.test`

      expect(causeFor(url)).toEqual({
        ...REFUSAL,
        eventType: 'm.room.message'
      })
    })

    it.each(['v3', 'unstable'])('names a refused redaction (%s)', version => {
      const url = `${CLIENT}/${version}/rooms/${ROOM}/redact/${EVENT}/txn1`

      expect(causeFor(url)).toEqual({ ...REFUSAL, eventType: 'redact' })
    })

    it('carries no room, event, transaction or user id, query or server message', () => {
      const urls = [
        `${CLIENT}/v3/rooms/${ROOM}/send/m.reaction/m1732.7?user_id=%40alice%3Ahs.test`,
        `${CLIENT}/v3/rooms/${ROOM}/redact/${EVENT}/m1732.7?user_id=%40alice%3Ahs.test`
      ]
      for (const url of urls) {
        expect(causeFor(url)).toHaveProperty('eventType')
        expect(JSON.stringify(sink.mock.calls)).not.toMatch(
          /secretroom|secretevent|m1732|alice|user_id|hs\.test|may not post/
        )
      }
    })

    it('keeps an event type of 128 characters', () => {
      const eventType = `m.${'a'.repeat(126)}`

      expect(causeFor(send(eventType))).toEqual({ ...REFUSAL, eventType })
    })

    it.each([
      ['longer than 128 characters', `m.${'a'.repeat(127)}`],
      ['a room id', ROOM],
      ['a room id written as is', '!secretroom.hs'],
      ['a room id without a server name', '!AbC.def'],
      ['an event id', EVENT],
      ['a user id', '%40alice%3Ahs.test'],
      ['a user id encoded twice', '%2540alice.test'],
      ['a text with a space', 'm.room%20message'],
      ['a text with a slash', 'm.room%2Fmessage'],
      ['a text with a line break', 'm.room.message%0A'],
      ['badly encoded', 'm.room.%E0%A4%A'],
      ['a lone percent sign', 'm.room.%'],
      ['empty', '']
    ])('gives no event type when it is %s', (_what, segment) => {
      expect(causeFor(send(segment))).toEqual(REFUSAL)
    })

    it.each([
      ['no URL', undefined],
      ['an empty URL', ''],
      ['a text that is no URL', 'not a url'],
      [
        'a state event',
        `${CLIENT}/v3/rooms/${ROOM}/state/m.room.topic/state.key`
      ],
      [
        'a to-device message',
        `${CLIENT}/v3/sendToDevice/m.room.encrypted/txn1`
      ],
      [
        'a send without transaction id',
        `${CLIENT}/v3/rooms/${ROOM}/send/m.reaction`
      ],
      ['a redaction without ids', `${CLIENT}/v3/rooms/${ROOM}/redact`],
      ['a room being joined', `${CLIENT}/v3/rooms/${ROOM}/join`],
      [
        'another API with the same path',
        `https://hs.test/api/rooms/${ROOM}/send/m.reaction/txn1`
      ],
      [
        'a send path in the query string only',
        `${CLIENT}/v3/sync?next=/_matrix/client/v3/rooms/a/send/m.reaction/txn1`
      ]
    ])('gives no event type for %s', (_what, url) => {
      expect(causeFor(url)).toEqual(REFUSAL)
    })
  })

  // A tab came back after a while and showed no new message (Dia, v0.17.2,
  // 2026-11-25): something threw while the SDK read a sliding sync response,
  // the loop ended for good and the SDK said so at the info level only. The
  // end of the sync is an error of the SDK: it reaches the sink as one.
  describe('the end of the sync, which the SDK logs as info (client.js startClient)', () => {
    const ABORTED = 'Sync startup aborted with an error:'
    let sink: jest.Mock<undefined, [string, DiagnosticCause?]>
    beforeEach(() => {
      sink = jest.fn<undefined, [string, DiagnosticCause?]>()
      setSdkErrorSink(sink)
    })
    afterEach(() => {
      setSdkErrorSink(() => undefined)
      jest.restoreAllMocks()
    })

    it('is reported with the class of what ended it, never its message', () => {
      quietLogger.info(ABORTED, new TypeError(`no room ${SECRET}`))

      expect(sink).toHaveBeenCalledTimes(1)
      expect(sink).toHaveBeenCalledWith(ABORTED, { errorClass: 'TypeError' })
      expect(JSON.stringify(sink.mock.calls)).not.toContain(SECRET)
    })

    it('carries the code of a server error that ended it', () => {
      quietLogger.info(ABORTED, forbidden())

      expect(sink).toHaveBeenCalledWith(ABORTED, {
        errcode: 'M_FORBIDDEN',
        httpStatus: 403,
        errorClass: 'MatrixError',
        eventType: 'm.room.message'
      })
    })

    it('is reported from a child logger too', () => {
      quietLogger.getChild('sync').info(ABORTED, new Error('x'))

      expect(sink).toHaveBeenCalledTimes(1)
    })

    it('leaves every other info message of the SDK silent', () => {
      quietLogger.info('Sync startup', new Error('x'))
      quietLogger.info(`Joined ${SECRET}`)
      quietLogger.info(new Error('x'))

      expect(sink).not.toHaveBeenCalled()
    })
  })
})
