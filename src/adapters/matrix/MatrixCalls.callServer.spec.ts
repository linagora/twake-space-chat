import { InMemoryDiagnostics } from '@/adapters/memory/InMemoryDiagnostics'

import { MatrixCalls } from './MatrixCalls'

/*
 * Issue #1245 (cannot start a call on dev): the one code `token_failed` hid
 * the different failures of POST {focus}/sfu/get. D703 told three apart; the
 * next report must name the cause (D757), so the port now tells four:
 * - the call server answered with an HTTP error: `token_refused`, carrying
 *   the HTTP status, and the Matrix `errcode` of the body when it has one;
 * - it could not be reached (network, CORS): `connection_failed`;
 * - it did not answer in time: `token_timeout` (was `connection_failed`);
 * - it answered 200 with a body that is no call server: `token_bad_response`.
 * Each one is reported once to the diagnostics, as D723 does for the SDK: the
 * operation names the token request and its case
 * (`fetch-call-server:refused`, `:unreachable`, `:timeout`, `:bad_answer`),
 * the cause carries the HTTP status, the errcode or the class of the error.
 * Never the token nor personal data (user id, room id, device id, focus
 * address, the text of the body).
 * A 429 or a 503 with a Retry-After is asked again once after that delay,
 * never for longer than a few seconds (the convention of the side service,
 * `retryAfterMs` of `adapters/http.ts`).
 */

const ROOM_ID = '!secretroom:server'
const FOCUS = 'https://focus.example'
const OPENID = { access_token: 'OPENID-SECRET-TOKEN', token_type: 'Bearer' }
const SECRETS = [
  'OPENID-SECRET-TOKEN',
  '@alice:server',
  '!secretroom',
  'DEVICESECRET',
  'focus.example'
]

function callsWith(diagnostics: InMemoryDiagnostics): MatrixCalls {
  const client = {
    on: jest.fn(),
    isInitialSyncComplete: () => false,
    matrixRTC: { on: jest.fn() },
    getRoom: () => null,
    getCrypto: () => undefined,
    getUserId: () => '@alice:server',
    getDeviceId: () => 'DEVICESECRET',
    getOpenIdToken: () => Promise.resolve(OPENID)
  } as never
  return new MatrixCalls(client, () => Promise.resolve(FOCUS), diagnostics)
}

/** An HTTP error of the call server, with the body and headers it may send. */
const refusal = (
  status: number,
  options: { body?: unknown; retryAfter?: string } = {}
): Response =>
  ({
    ok: false,
    status,
    headers: new Headers(
      options.retryAfter === undefined
        ? {}
        : { 'retry-after': options.retryAfter }
    ),
    json: () =>
      options.body === undefined
        ? Promise.reject(new SyntaxError('no body'))
        : Promise.resolve(options.body)
  }) as Response

const answer = (json: () => Promise<unknown>): Response =>
  ({ ok: true, status: 200, headers: new Headers(), json }) as Response

const good = (): Response =>
  answer(() => Promise.resolve({ url: 'wss://lk', jwt: 'JWT' }))

const GOOD_RESULT = {
  ok: true,
  server: { url: 'wss://lk', token: 'JWT', isEncrypted: false }
}

/** The call server answers these, one per request; the last one from then on. */
const answers = (...responses: Response[]): jest.Mock => {
  const fetchMock = jest.fn()
  for (const response of responses) fetchMock.mockResolvedValueOnce(response)
  fetchMock.mockResolvedValue(responses.at(-1))
  global.fetch = fetchMock
  return fetchMock
}
const fails = (error: Error): void => {
  global.fetch = jest.fn().mockRejectedValue(error)
}

const timeoutError = (): Error =>
  Object.assign(new Error('signal timed out'), { name: 'TimeoutError' })

const reportedText = (diagnostics: InMemoryDiagnostics): string =>
  JSON.stringify(
    diagnostics.reports.map(({ error, context }) => ({
      name: error instanceof Error ? error.name : String(error),
      message: error instanceof Error ? error.message : '',
      context
    }))
  )

const expectNothingPersonal = (diagnostics: InMemoryDiagnostics): void => {
  const text = reportedText(diagnostics)
  for (const secret of SECRETS) expect(text).not.toContain(secret)
}

const originalFetch = global.fetch
afterEach(() => {
  global.fetch = originalFetch
  jest.useRealTimers()
})

describe('the call server answers with an HTTP error', () => {
  it.each([401, 403, 404, 500, 502])(
    'says it refused, with the status %i',
    async status => {
      const diagnostics = new InMemoryDiagnostics()
      answers(refusal(status))
      const result = await callsWith(diagnostics).fetchCallServer(
        ROOM_ID,
        FOCUS
      )
      expect(result).toEqual({ ok: false, error: 'token_refused', status })
    }
  )

  it('gives the Matrix errcode of the body with the status', async () => {
    const diagnostics = new InMemoryDiagnostics()
    answers(
      refusal(403, { body: { errcode: 'M_FORBIDDEN', error: 'Not allowed' } })
    )
    const result = await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)
    expect(result).toEqual({
      ok: false,
      error: 'token_refused',
      status: 403,
      errcode: 'M_FORBIDDEN'
    })
  })

  it('reports the token request as refused, with its status and errcode, and nothing personal', async () => {
    const diagnostics = new InMemoryDiagnostics()
    answers(
      refusal(502, {
        body: {
          errcode: 'M_UNKNOWN',
          error: '@alice:server may not join !secretroom:server'
        }
      })
    )
    await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)

    expect(diagnostics.reports).toHaveLength(1)
    expect(diagnostics.reports[0]?.context).toEqual({
      area: 'calls',
      operation: 'fetch-call-server:refused',
      cause: { httpStatus: 502, errcode: 'M_UNKNOWN' }
    })
    expectNothingPersonal(diagnostics)
  })

  it('reports a refusal without errcode with its status alone', async () => {
    const diagnostics = new InMemoryDiagnostics()
    answers(refusal(500, { body: { error: 'boom' } }))
    await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)

    expect(diagnostics.reports).toHaveLength(1)
    expect(diagnostics.reports[0]?.context).toEqual({
      area: 'calls',
      operation: 'fetch-call-server:refused',
      cause: { httpStatus: 500 }
    })
  })

  // The server writes the errcode: only the shape of a Matrix code is kept
  // (D723), anything else could carry an id
  it.each([
    ['a sentence with ids', '@alice:server not in !secretroom:server'],
    ['a number', 42],
    ['a code longer than 64 characters', `M_${'X'.repeat(80)}`]
  ])('drops an errcode that is %s', async (_label, errcode) => {
    const diagnostics = new InMemoryDiagnostics()
    answers(refusal(403, { body: { errcode } }))
    const result = await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)

    expect(result).toEqual({ ok: false, error: 'token_refused', status: 403 })
    expect(JSON.stringify(result)).not.toContain('secretroom')
    expect(diagnostics.reports[0]?.context.cause).toEqual({ httpStatus: 403 })
    expectNothingPersonal(diagnostics)
  })
})

describe('the call server cannot be reached', () => {
  it('says it is unreachable on a network or CORS error', async () => {
    const diagnostics = new InMemoryDiagnostics()
    fails(new TypeError('Failed to fetch https://focus.example/sfu/get'))
    const result = await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)
    expect(result).toEqual({ ok: false, error: 'connection_failed' })
  })

  it('reports the token request as unreachable, with the class of the error, and nothing personal', async () => {
    const diagnostics = new InMemoryDiagnostics()
    fails(new TypeError('Failed to fetch https://focus.example/sfu/get'))
    await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)

    expect(diagnostics.reports).toHaveLength(1)
    expect(diagnostics.reports[0]?.context).toEqual({
      area: 'calls',
      operation: 'fetch-call-server:unreachable',
      cause: { errorClass: 'TypeError' }
    })
    expectNothingPersonal(diagnostics)
  })
})

describe('the call server does not answer in time', () => {
  it('says it timed out, not that it is unreachable', async () => {
    const diagnostics = new InMemoryDiagnostics()
    fails(timeoutError())
    const result = await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)
    expect(result).toEqual({ ok: false, error: 'token_timeout' })
  })

  it('reports the token request as timed out, and nothing personal', async () => {
    const diagnostics = new InMemoryDiagnostics()
    fails(timeoutError())
    await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)

    expect(diagnostics.reports).toHaveLength(1)
    expect(diagnostics.reports[0]?.context).toMatchObject({
      area: 'calls',
      operation: 'fetch-call-server:timeout'
    })
    expectNothingPersonal(diagnostics)
  })
})

describe('the call server answers with something that is no call server', () => {
  it.each([
    ['a body that is not JSON', () => Promise.reject(new SyntaxError('x'))],
    ['a body without the url', () => Promise.resolve({ jwt: 'T' })],
    ['a body without the token', () => Promise.resolve({ url: 'wss://x' })]
  ])('says the answer is bad on %s', async (_label, json) => {
    const diagnostics = new InMemoryDiagnostics()
    answers(answer(json))
    const result = await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)

    expect(result).toEqual({ ok: false, error: 'token_bad_response' })
    expect(diagnostics.reports).toHaveLength(1)
  })

  it('reports the token request as a bad answer, with its status and without the body', async () => {
    const diagnostics = new InMemoryDiagnostics()
    answers(answer(() => Promise.resolve({ url: 3, jwt: 'JWT-SECRET' })))
    await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)

    expect(diagnostics.reports[0]?.context).toEqual({
      area: 'calls',
      operation: 'fetch-call-server:bad_answer',
      cause: { httpStatus: 200 }
    })
    expect(reportedText(diagnostics)).not.toContain('JWT-SECRET')
    expectNothingPersonal(diagnostics)
  })
})

describe('the call server asks to come back later (Retry-After)', () => {
  /** The outcome once known; null while the request still waits. */
  const outcomeOf = (pending: Promise<unknown>): (() => unknown) => {
    let outcome: unknown = null
    void pending.then(result => {
      outcome = result
      return undefined
    })
    return () => outcome
  }

  it.each([503, 429])(
    'asks a %i again once, after the delay it gave, and gives the server',
    async status => {
      jest.useFakeTimers()
      const diagnostics = new InMemoryDiagnostics()
      const fetchMock = answers(refusal(status, { retryAfter: '2' }), good())
      const outcome = outcomeOf(
        callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)
      )

      await jest.advanceTimersByTimeAsync(1900)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(outcome()).toBe(null)

      await jest.advanceTimersByTimeAsync(200)
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(outcome()).toEqual(GOOD_RESULT)
    }
  )

  it('fails after the second refusal: one more try, never a loop, one report', async () => {
    jest.useFakeTimers()
    const diagnostics = new InMemoryDiagnostics()
    const fetchMock = answers(refusal(503, { retryAfter: '1' }))
    const outcome = outcomeOf(
      callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)
    )

    await jest.advanceTimersByTimeAsync(30_000)

    expect(outcome()).toEqual({
      ok: false,
      error: 'token_refused',
      status: 503
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(diagnostics.reports).toHaveLength(1)
    expect(diagnostics.reports[0]?.context).toMatchObject({
      operation: 'fetch-call-server:refused',
      cause: { httpStatus: 503 }
    })
  })

  it.each([503, 429])(
    'fails at once on a %i that gives no delay',
    async status => {
      jest.useFakeTimers()
      const diagnostics = new InMemoryDiagnostics()
      const fetchMock = answers(refusal(status), good())
      const outcome = outcomeOf(
        callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)
      )

      await jest.advanceTimersByTimeAsync(0)

      expect(outcome()).toEqual({ ok: false, error: 'token_refused', status })
      expect(fetchMock).toHaveBeenCalledTimes(1)
    }
  )

  it('never asks again for another error, whatever its Retry-After', async () => {
    jest.useFakeTimers()
    const diagnostics = new InMemoryDiagnostics()
    const fetchMock = answers(refusal(500, { retryAfter: '1' }), good())
    const outcome = outcomeOf(
      callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)
    )

    await jest.advanceTimersByTimeAsync(30_000)

    expect(outcome()).toEqual({
      ok: false,
      error: 'token_refused',
      status: 500
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  // « A few seconds »: 5 s here, the pause of the side service elsewhere.
  // Whether a longer delay is cut short or not waited at all is left open.
  it('never keeps the user waiting more than a few seconds, whatever the delay asked', async () => {
    jest.useFakeTimers()
    const diagnostics = new InMemoryDiagnostics()
    const fetchMock = answers(refusal(503, { retryAfter: '120' }), good())
    const outcome = outcomeOf(
      callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)
    )

    await jest.advanceTimersByTimeAsync(5000)

    expect(outcome()).not.toBe(null)
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(2)
  })
})

it('still gives the server on a good answer, and reports nothing', async () => {
  const diagnostics = new InMemoryDiagnostics()
  const fetchMock = answers(good())
  const result = await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)
  expect(result).toEqual(GOOD_RESULT)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(diagnostics.reports).toHaveLength(0)
})
