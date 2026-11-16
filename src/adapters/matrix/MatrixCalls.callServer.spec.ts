import { InMemoryDiagnostics } from '@/adapters/memory/InMemoryDiagnostics'

import { MatrixCalls } from './MatrixCalls'

/*
 * Issue #1245 (cannot start a call on dev): the one code `token_failed` hid
 * four different failures of POST {focus}/sfu/get. The user and the team
 * must be told which one it is:
 * - the call server answered with an HTTP error: `token_refused`, carrying
 *   the HTTP status;
 * - the call server could not be reached (network, CORS, timeout):
 *   `connection_failed`;
 * - it answered 200 with a body that is no call server: `token_bad_response`.
 * Each one is also reported to the diagnostics, with the HTTP status or the
 * name of the error, never the token nor personal data (user id, room id,
 * device id, focus address).
 */

const ROOM_ID = '!secretroom:server'
const FOCUS = 'https://focus.example'
const OPENID = { access_token: 'OPENID-SECRET-TOKEN', token_type: 'Bearer' }

function callsWith(diagnostics: InMemoryDiagnostics): MatrixCalls {
  const client = {
    on: jest.fn(),
    isInitialSyncComplete: () => false,
    matrixRTC: { on: jest.fn() },
    getRoom: () => null,
    getUserId: () => '@alice:server',
    getDeviceId: () => 'DEVICESECRET',
    getOpenIdToken: () => Promise.resolve(OPENID)
  } as never
  return new MatrixCalls(client, () => Promise.resolve(FOCUS), diagnostics)
}

const answers = (response: Partial<Response>): void => {
  global.fetch = jest.fn(() => Promise.resolve(response as Response))
}
const fails = (error: Error): void => {
  global.fetch = jest.fn(() => Promise.reject(error))
}

const reportedText = (diagnostics: InMemoryDiagnostics): string =>
  JSON.stringify(
    diagnostics.reports.map(({ error, context }) => ({
      name: error instanceof Error ? error.name : String(error),
      message: error instanceof Error ? error.message : '',
      context
    }))
  )

const originalFetch = global.fetch
afterEach(() => {
  global.fetch = originalFetch
})

describe('the call server answers with an HTTP error', () => {
  it.each([401, 403, 404, 500, 503])(
    'says it refused, with the status %i',
    async status => {
      const diagnostics = new InMemoryDiagnostics()
      answers({ ok: false, status })
      const result = await callsWith(diagnostics).fetchCallServer(
        ROOM_ID,
        FOCUS
      )
      expect(result).toEqual({ ok: false, error: 'token_refused', status })
    }
  )

  it('reports the HTTP status, and nothing personal', async () => {
    const diagnostics = new InMemoryDiagnostics()
    answers({ ok: false, status: 503 })
    await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)

    expect(diagnostics.reports).toHaveLength(1)
    const text = reportedText(diagnostics)
    expect(text).toContain('503')
    for (const secret of [
      'OPENID-SECRET-TOKEN',
      '@alice:server',
      '!secretroom',
      'DEVICESECRET',
      'focus.example'
    ]) {
      expect(text).not.toContain(secret)
    }
  })
})

describe('the call server cannot be reached', () => {
  it.each([
    ['a network or CORS error', new TypeError('Failed to fetch')],
    [
      'a timeout',
      Object.assign(new Error('signal timed out'), { name: 'TimeoutError' })
    ]
  ])('says it is unreachable on %s', async (_label, error) => {
    const diagnostics = new InMemoryDiagnostics()
    fails(error)
    const result = await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)
    expect(result).toEqual({ ok: false, error: 'connection_failed' })
  })

  it('reports the name of the error, and nothing personal', async () => {
    const diagnostics = new InMemoryDiagnostics()
    fails(
      Object.assign(new Error('signal timed out'), { name: 'TimeoutError' })
    )
    await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)

    expect(diagnostics.reports).toHaveLength(1)
    const text = reportedText(diagnostics)
    expect(text).toContain('TimeoutError')
    expect(text).not.toContain('OPENID-SECRET-TOKEN')
    expect(text).not.toContain('@alice:server')
  })
})

describe('the call server answers with something that is no call server', () => {
  it.each([
    ['a body that is not JSON', () => Promise.reject(new SyntaxError('x'))],
    ['a body without the url', () => Promise.resolve({ jwt: 'T' })],
    ['a body without the token', () => Promise.resolve({ url: 'wss://x' })]
  ])('says the answer is bad on %s', async (_label, json) => {
    const diagnostics = new InMemoryDiagnostics()
    answers({ ok: true, status: 200, json })
    const result = await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)

    expect(result).toEqual({ ok: false, error: 'token_bad_response' })
    expect(diagnostics.reports).toHaveLength(1)
  })

  it('reports the failure without the body', async () => {
    const diagnostics = new InMemoryDiagnostics()
    answers({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ url: 3, jwt: 'JWT-SECRET' })
    })
    await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)
    expect(reportedText(diagnostics)).not.toContain('JWT-SECRET')
  })
})

it('still gives the server on a good answer, and reports nothing', async () => {
  const diagnostics = new InMemoryDiagnostics()
  answers({
    ok: true,
    status: 200,
    json: () => Promise.resolve({ url: 'wss://lk', jwt: 'JWT' })
  })
  const result = await callsWith(diagnostics).fetchCallServer(ROOM_ID, FOCUS)
  expect(result).toEqual({
    ok: true,
    server: { url: 'wss://lk', token: 'JWT', isEncrypted: false }
  })
  expect(diagnostics.reports).toHaveLength(0)
})
