import { MeetActions, meetRoomOf } from './MeetActions'

const jwt = (claims: Record<string, unknown>): string =>
  `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`

const TOKEN = jwt({
  sub: '@alice:localhost:DEV',
  video: { room: '7c9e6679-7425-40de-944b-e07fc1f90ae7' }
})

/** What a request to Meet asked: its URL, its headers, its JSON body. */
interface Sent {
  url: string
  method: string | undefined
  headers: unknown
  body: unknown
}

describe('MeetActions', () => {
  const realFetch = global.fetch
  let fetchMock: jest.Mock
  let status = 200
  /** What Meet answers, by the Authorization header it receives. */
  let reply: (authorization: string) => number | Error = () => status
  const authOf = (request: Sent): string =>
    (request.headers as Record<string, string>).authorization ?? ''
  const sent = (): Sent[] =>
    fetchMock.mock.calls.map(([url, init]: [string, RequestInit]) => ({
      url,
      method: init.method,
      headers: init.headers,
      body:
        typeof init.body === 'string'
          ? (JSON.parse(init.body) as unknown)
          : init.body
    }))

  beforeEach(() => {
    status = 200
    reply = () => status
    fetchMock = jest.fn((_url: string, init: RequestInit) => {
      const answer = reply(
        (init.headers as Record<string, string>).authorization ?? ''
      )
      return answer instanceof Error
        ? Promise.reject(answer)
        : Promise.resolve(new Response('{}', { status: answer }))
    })
    global.fetch = fetchMock
  })

  afterEach(() => {
    global.fetch = realFetch
  })

  it('reads the Meet room from the token', () => {
    expect(meetRoomOf(TOKEN)).toBe('7c9e6679-7425-40de-944b-e07fc1f90ae7')
    expect(meetRoomOf('nope')).toBe(null)
    expect(meetRoomOf(jwt({ video: {} }))).toBe(null)
  })

  it('says a token is over a little before its date, never without a date', () => {
    const actions = new MeetActions('https://meet.test')
    const inSeconds = (seconds: number): string =>
      jwt({ exp: Math.floor(Date.now() / 1000) + seconds })

    expect(actions.isExpired({ token: inSeconds(-1) })).toBe(true)
    expect(actions.isExpired({ token: inSeconds(10) })).toBe(true)
    expect(actions.isExpired({ token: inSeconds(600) })).toBe(false)
    expect(actions.isExpired({ token: TOKEN })).toBe(false)
  })

  it('knows two tokens of the same Meet room, and never two without a room', () => {
    const actions = new MeetActions('https://meet.test')
    const other = jwt({ video: { room: 'another-room' } })

    expect(actions.isSameCall({ token: TOKEN }, { token: TOKEN })).toBe(true)
    expect(actions.isSameCall({ token: TOKEN }, { token: other })).toBe(false)
    expect(actions.isSameCall({ token: 'x' }, { token: 'x' })).toBe(false)
  })

  it('posts the action to the room of the token, with the token under the X-LiveKit-Token scheme', async () => {
    const actions = new MeetActions('http://127.0.0.1:8071/')

    const result = await actions.setHandRaised({ token: TOKEN }, true)

    expect(result).toEqual({ ok: true })
    expect(sent()).toEqual([
      {
        url: 'http://127.0.0.1:8071/api/v1.0/rooms/7c9e6679-7425-40de-944b-e07fc1f90ae7/toggle-hand/',
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `X-LiveKit-Token ${TOKEN}`
        },
        body: { raised: true }
      }
    ])
  })

  it('starts a screen recording, and stops it', async () => {
    const actions = new MeetActions('http://meet.test')

    await actions.startRecording({ token: TOKEN })
    await actions.stopRecording({ token: TOKEN })

    expect(sent().map(request => request.url.split('/').at(-2))).toEqual([
      'start-recording',
      'stop-recording'
    ])
    expect(sent()[0]?.body).toEqual({ mode: 'screen_recording' })
  })

  it('takes a stop of what already stopped as done: the server is late to say it', async () => {
    status = 404
    const actions = new MeetActions('http://meet.test')

    expect(await actions.stopRecording({ token: TOKEN })).toEqual({ ok: true })
    expect(await actions.stopTranscription({ token: TOKEN })).toEqual({
      ok: true
    })
  })

  it('takes a start while one runs as done: the call server shows which', async () => {
    status = 409
    const actions = new MeetActions('http://meet.test')

    expect(await actions.startRecording({ token: TOKEN })).toEqual({ ok: true })
    expect(await actions.startTranscription({ token: TOKEN })).toEqual({
      ok: true
    })
  })

  it('still fails on a start that is not found', async () => {
    status = 404
    const actions = new MeetActions('http://meet.test')

    expect(await actions.startTranscription({ token: TOKEN })).toEqual({
      ok: false,
      error: 'meet_failed'
    })
  })

  it('asks for the transcription as a recording of Meet in its own mode', async () => {
    const actions = new MeetActions('http://meet.test')

    await actions.startTranscription({ token: TOKEN })
    await actions.stopTranscription({ token: TOKEN })

    const requests = sent()
    expect(requests.map(request => request.url.split('/').at(-2))).toEqual([
      'start-recording',
      'stop-recording'
    ])
    expect(requests[0]?.body).toEqual({ mode: 'transcript' })
  })

  it('says when Meet refuses, and when it fails', async () => {
    const actions = new MeetActions('http://meet.test')

    status = 403
    expect(await actions.startSubtitles({ token: TOKEN })).toEqual({
      ok: false,
      error: 'meet_forbidden'
    })
    status = 502
    expect(await actions.startSubtitles({ token: TOKEN })).toEqual({
      ok: false,
      error: 'meet_failed'
    })
    expect(await actions.startSubtitles({ token: 'nope' })).toEqual({
      ok: false,
      error: 'meet_failed'
    })
  })

  describe('authorization scheme', () => {
    const NEW = `X-LiveKit-Token ${TOKEN}`
    const OLD = `Bearer ${TOKEN}`
    const oldMeetOnly = (authorization: string): number =>
      authorization === OLD ? 200 : 401

    it('tries the X-LiveKit-Token scheme first, then Bearer once when Meet answers 401', async () => {
      reply = oldMeetOnly
      const actions = new MeetActions('http://meet.test')

      const result = await actions.setHandRaised({ token: TOKEN }, true)

      expect(result).toEqual({ ok: true })
      const requests = sent()
      expect(requests.map(authOf)).toEqual([NEW, OLD])
      expect(requests[1]).toEqual({
        ...requests[0],
        headers: requests[1]?.headers
      })
    })

    it('also falls back to Bearer on a 403', async () => {
      reply = authorization => (authorization === OLD ? 200 : 403)
      const actions = new MeetActions('http://meet.test')

      expect(await actions.startSubtitles({ token: TOKEN })).toEqual({
        ok: true
      })
      expect(sent().map(authOf)).toEqual([NEW, OLD])
    })

    it('remembers the scheme that worked: the next actions leave with it directly', async () => {
      reply = oldMeetOnly
      const actions = new MeetActions('http://meet.test')

      await actions.startSubtitles({ token: TOKEN })
      await actions.setHandRaised({ token: TOKEN }, false)
      await actions.startRecording({ token: TOKEN })

      expect(sent().map(authOf)).toEqual([NEW, OLD, OLD, OLD])
    })

    it('keeps the new scheme when it worked, with no second request', async () => {
      const actions = new MeetActions('http://meet.test')

      await actions.startSubtitles({ token: TOKEN })
      await actions.setHandRaised({ token: TOKEN }, true)

      expect(sent().map(authOf)).toEqual([NEW, NEW])
    })

    it('remembers per instance: another Meet starts again with the new scheme', async () => {
      reply = oldMeetOnly
      await new MeetActions('http://old.test').startSubtitles({ token: TOKEN })
      fetchMock.mockClear()

      await new MeetActions('http://new.test').startSubtitles({ token: TOKEN })

      expect(sent().map(authOf)).toEqual([NEW, OLD])
    })

    it('stops after one retry when both schemes are refused, with the error of the last answer', async () => {
      const actions = new MeetActions('http://meet.test')

      reply = authorization => (authorization === OLD ? 403 : 401)
      expect(await actions.startSubtitles({ token: TOKEN })).toEqual({
        ok: false,
        error: 'meet_forbidden'
      })
      expect(sent()).toHaveLength(2)

      fetchMock.mockClear()
      reply = authorization => (authorization === OLD ? 502 : 401)
      expect(await actions.startSubtitles({ token: TOKEN })).toEqual({
        ok: false,
        error: 'meet_failed'
      })
      expect(sent()).toHaveLength(2)
    })

    it('remembers nothing from a refusal of both: the next action tries the new scheme first', async () => {
      const actions = new MeetActions('http://meet.test')
      reply = () => 401
      await actions.startSubtitles({ token: TOKEN })
      fetchMock.mockClear()

      await actions.startSubtitles({ token: TOKEN })

      expect(sent().map(authOf)).toEqual([NEW, OLD])
    })

    it('does not fall back on a network failure or a timeout', async () => {
      const actions = new MeetActions('http://meet.test')

      reply = () => new TypeError('fetch failed')
      expect(await actions.startSubtitles({ token: TOKEN })).toEqual({
        ok: false,
        error: 'meet_failed'
      })
      reply = () => new DOMException('timeout', 'TimeoutError')
      expect(await actions.startSubtitles({ token: TOKEN })).toEqual({
        ok: false,
        error: 'meet_failed'
      })

      expect(sent().map(authOf)).toEqual([NEW, NEW])
    })

    it('says meet_failed when the retry itself fails on the network', async () => {
      reply = authorization =>
        authorization === OLD ? new TypeError('fetch failed') : 401
      const actions = new MeetActions('http://meet.test')

      expect(await actions.startSubtitles({ token: TOKEN })).toEqual({
        ok: false,
        error: 'meet_failed'
      })
      expect(sent()).toHaveLength(2)
    })

    it('does not fall back on other statuses, "already done" ones included', async () => {
      const actions = new MeetActions('http://meet.test')

      status = 502
      await actions.startSubtitles({ token: TOKEN })
      status = 404
      await actions.startTranscription({ token: TOKEN })
      status = 409
      expect(await actions.startRecording({ token: TOKEN })).toEqual({
        ok: true
      })
      status = 404
      expect(await actions.stopRecording({ token: TOKEN })).toEqual({
        ok: true
      })

      expect(sent().map(authOf)).toEqual([NEW, NEW, NEW, NEW])
    })

    it('takes an "already done" status of the retry as done', async () => {
      reply = authorization => (authorization === OLD ? 409 : 401)
      const actions = new MeetActions('http://meet.test')

      expect(await actions.startRecording({ token: TOKEN })).toEqual({
        ok: true
      })
      expect(sent().map(authOf)).toEqual([NEW, OLD])
    })

    it('never puts the token in a URL', async () => {
      reply = oldMeetOnly
      const actions = new MeetActions('http://meet.test')

      await actions.startSubtitles({ token: TOKEN })

      for (const request of sent()) expect(request.url).not.toContain(TOKEN)
    })
  })

  describe('a token near its expiry', () => {
    const NOW = Date.UTC(2026, 10, 12, 12, 0, 0)
    const MARGIN_S = 30
    const nowS = NOW / 1000
    const expiring = (exp: number): { token: string } => ({
      token: jwt({ exp })
    })

    beforeEach(() => {
      jest.useFakeTimers().setSystemTime(NOW)
    })
    afterEach(() => {
      jest.useRealTimers()
    })

    it('is still taken by Meet exactly at the 30 s margin', () => {
      const actions = new MeetActions('http://meet.test')

      expect(actions.isExpired(expiring(nowS + MARGIN_S))).toBe(false)
    })

    it('is expired one second inside the margin', () => {
      const actions = new MeetActions('http://meet.test')

      expect(actions.isExpired(expiring(nowS + MARGIN_S - 1))).toBe(true)
    })

    it('is not expired one second outside the margin', () => {
      const actions = new MeetActions('http://meet.test')

      expect(actions.isExpired(expiring(nowS + MARGIN_S + 1))).toBe(false)
    })
  })
})
