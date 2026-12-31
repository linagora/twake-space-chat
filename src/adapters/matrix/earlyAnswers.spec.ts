import { askEarly, fetchWithEarlyAnswers, takeOwnKeys } from './earlyAnswers'
import { type MatrixCredentials } from './matrixLogin'

jest.mock('@matrix-org/matrix-sdk-crypto-wasm', () => ({
  initAsync: () => Promise.resolve()
}))
jest.mock('matrix-js-sdk/lib/rust-crypto/index.js', () => ({}))

const HS = 'https://hs.test'
const VERSIONS = `${HS}/_matrix/client/versions`
const PUSH_RULES = `${HS}/_matrix/client/v3/pushrules/`
const KEYS = `${HS}/_matrix/client/v3/keys/query`

let nextToken = 0
const credentials = (): MatrixCredentials => ({
  homeserverUrl: HS,
  userId: '@a:hs.test',
  deviceId: 'D',
  accessToken: `token${String((nextToken += 1))}`
})

describe('the answers asked before the client starts', () => {
  const realFetch = globalThis.fetch
  let asked: string[] = []
  let status = 200

  beforeEach(() => {
    asked = []
    status = 200
    globalThis.fetch = jest.fn((input: RequestInfo | URL) => {
      asked.push(input as string)
      return Promise.resolve(
        new Response(JSON.stringify({ url: input as string }), { status })
      )
    })
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
    globalThis.fetch = realFetch
  })

  it('serve the first request of the client, and only that one', async () => {
    const account = credentials()
    askEarly(account)
    expect(asked).toEqual([VERSIONS, PUSH_RULES, KEYS])
    const clientFetch = fetchWithEarlyAnswers(account.accessToken)

    const first = await clientFetch(PUSH_RULES, { method: 'GET' })
    expect(await first.json()).toEqual({ url: PUSH_RULES })
    expect(asked).toHaveLength(3)

    await clientFetch(PUSH_RULES, { method: 'GET' })
    expect(asked).toHaveLength(4)
  })

  it('leave a refused token to the request of the client, which sees the 401', async () => {
    status = 401
    const account = credentials()
    askEarly(account)

    const answer = await fetchWithEarlyAnswers(account.accessToken)(
      PUSH_RULES,
      { method: 'GET' }
    )

    expect(answer.status).toBe(401)
    expect(asked.filter(url => url === PUSH_RULES)).toHaveLength(2)
    expect(await takeOwnKeys(account.accessToken)).toBeNull()
  })

  it('never serve another session, nor a write to the same address', async () => {
    const account = credentials()
    askEarly(account)

    await fetchWithEarlyAnswers('another')(PUSH_RULES, { method: 'GET' })
    await fetchWithEarlyAnswers(account.accessToken)(PUSH_RULES, {
      method: 'PUT'
    })

    expect(asked).toHaveLength(5)
  })

  it('are dropped when the account does not start', async () => {
    const account = credentials()
    askEarly(account)
    jest.advanceTimersByTime(15_000)

    await fetchWithEarlyAnswers(account.accessToken)(VERSIONS)

    expect(asked).toHaveLength(4)
    expect(await takeOwnKeys(account.accessToken)).toBeNull()
  })

  it('do not answer a client that stopped meanwhile', async () => {
    const account = credentials()
    askEarly(account)
    const stopped = new AbortController()
    const answer = fetchWithEarlyAnswers(account.accessToken)(VERSIONS, {
      signal: stopped.signal
    })
    stopped.abort()

    await expect(answer).rejects.toThrow('aborted')
  })
})
