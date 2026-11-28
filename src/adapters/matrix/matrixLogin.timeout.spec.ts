// #1360: back from the SSO, the exchange of the login token is the last
// request of the boot without a time limit. A POST /login that never
// answers must fail (the sign-in is offered again) instead of keeping the
// splash forever, as every other request of the boot does (D676).
import { loginWithToken } from './matrixLogin'

describe('loginWithToken, a homeserver that never answers (#1360)', () => {
  const realFetch = globalThis.fetch
  beforeEach(() => {
    jest.useFakeTimers()
    globalThis.fetch = jest.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new Error('aborted'))
          })
        })
    ) as typeof fetch
  })
  afterEach(() => {
    jest.useRealTimers()
    globalThis.fetch = realFetch
  })

  it('gives up within a time limit, so that the sign-in can be offered again', async () => {
    let outcome: 'waiting' | 'signed in' | 'failed' = 'waiting'

    void loginWithToken('https://hs.test', 'token')
      .then(() => 'signed in' as const)
      .catch(() => 'failed' as const)
      .then(settled => {
        outcome = settled
        return settled
      })
    await jest.advanceTimersByTimeAsync(60_000)

    expect(globalThis.fetch).toHaveBeenCalled()
    expect(outcome).toBe('failed')
  })
})
