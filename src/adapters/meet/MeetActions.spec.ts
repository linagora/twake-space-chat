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
    fetchMock = jest.fn(() => Promise.resolve(new Response('{}', { status })))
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

  it('posts the action to the room of the token, with the token as bearer', async () => {
    const actions = new MeetActions('http://127.0.0.1:8071/')

    const result = await actions.setHandRaised({ token: TOKEN }, true)

    expect(result).toEqual({ ok: true })
    expect(sent()).toEqual([
      {
        url: 'http://127.0.0.1:8071/api/v1.0/rooms/7c9e6679-7425-40de-944b-e07fc1f90ae7/toggle-hand/',
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${TOKEN}`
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

  it('prepares the LinTO bot, then says it started', async () => {
    const actions = new MeetActions('http://meet.test')

    await actions.startTranscription({ token: TOKEN })

    const requests = sent()
    expect(
      requests.map(request => request.url.split('/').slice(-3, -1).join('/'))
    ).toEqual(['linto/prepare', 'linto/started'])
    const prepared = requests[0]?.body as { channel_id: string }
    expect(requests[1]?.body).toEqual({
      session_id: prepared.channel_id,
      channel_id: prepared.channel_id
    })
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
})
