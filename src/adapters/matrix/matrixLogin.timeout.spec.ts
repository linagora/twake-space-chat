import { loginWithToken } from './matrixLogin'

describe('loginWithToken, a homeserver that never answers (#1360)', () => {
  const realFetch = globalThis.fetch
  beforeEach(() => {
    jest.useFakeTimers()
    // Node runs AbortSignal.timeout on timers that fake timers do not reach
    jest.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
      const abort = new AbortController()
      setTimeout(() => {
        abort.abort()
      }, ms)
      return abort.signal
    })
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
    jest.restoreAllMocks()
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
