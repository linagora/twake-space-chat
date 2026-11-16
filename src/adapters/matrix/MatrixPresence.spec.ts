import { MatrixError, type MatrixClient } from 'matrix-js-sdk'

import { MatrixPresence } from './MatrixPresence'

const limited = (): MatrixError =>
  new MatrixError({ errcode: 'M_LIMIT_EXCEEDED', retry_after_ms: 1 }, 429)

/** A client whose setPresence fails `failures` times with a 429, then works. */
function fakeClient(failures: number): {
  presence: MatrixPresence
  calls: () => number
} {
  let calls = 0
  // eslint-disable-next-line no-restricted-syntax -- a stub of the one call used
  const client = {
    setPresence: () => {
      calls += 1
      return calls <= failures ? Promise.reject(limited()) : Promise.resolve()
    }
  } as unknown as MatrixClient
  return { presence: new MatrixPresence(client), calls: () => calls }
}

describe('MatrixPresence.saveStatus', () => {
  it('waits and retries once on M_LIMIT_EXCEEDED', async () => {
    const { presence, calls } = fakeClient(1)
    expect(await presence.saveStatus('Away')).toEqual({ ok: true })
    expect(calls()).toBe(2)
  })

  it('fails when the second try is limited too', async () => {
    const { presence, calls } = fakeClient(2)
    expect((await presence.saveStatus('Away')).ok).toBe(false)
    expect(calls()).toBe(2)
  })
})

describe('MatrixPresence presets', () => {
  it('puts the presence of the preset, and keeps the status', async () => {
    const sent: unknown[] = []
    // eslint-disable-next-line no-restricted-syntax -- a stub of the calls used
    const client = {
      getUserId: () => '@me:x',
      getPresence: () => Promise.resolve({ status_msg: 'Lunch' }),
      setPresence: (body: unknown) => {
        sent.push(body)
        return Promise.resolve()
      }
    } as unknown as MatrixClient
    const presence = new MatrixPresence(client)

    await presence.savePreset('dnd')
    await presence.savePreset('offline')
    await presence.saveStatus('Back', 'away')
    await presence.saveStatus('Later')

    expect(sent).toEqual([
      { presence: 'unavailable', status_msg: 'Lunch' },
      { presence: 'offline', status_msg: 'Lunch' },
      { presence: 'unavailable', status_msg: 'Back' },
      { presence: 'unavailable', status_msg: 'Later' }
    ])
  })
})

describe('MatrixPresence.subscribe', () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  it('reads again the statuses shown, and tells only their changes, without a /sync', async () => {
    jest.useFakeTimers()
    const statuses = new Map([['@bob:localhost', 'Away']])
    // A stub of getPresence alone: a second /sync would take the to-device
    // messages of the sliding sync, so the stub has none
    // eslint-disable-next-line no-restricted-syntax -- a stub of the one call used
    const client = {
      getUserId: () => null,
      getPresence: (userId: string) =>
        Promise.resolve({ status_msg: statuses.get(userId) ?? '' })
    } as unknown as MatrixClient
    const presence = new MatrixPresence(client)
    const heard: unknown[][] = []
    const stop = presence.subscribe((userId, status, state) => {
      heard.push([userId, status, state])
    })
    const unfocus = presence.subscribeFocus()
    const unshow = presence.subscribeShown('@bob:localhost')

    expect(await presence.fetchStatus('@bob:localhost')).toBe('Away')
    await jest.advanceTimersByTimeAsync(15_000)
    expect(heard).toEqual([])

    statuses.set('@bob:localhost', 'Back')
    await jest.advanceTimersByTimeAsync(15_000)
    expect(heard).toEqual([
      [
        '@bob:localhost',
        'Back',
        { isOnline: false, isAway: false, lastActiveAt: null }
      ]
    ])
    unshow()
    unfocus()
    stop()
  })

  function countingClient(): {
    presence: MatrixPresence
    reads: (userId: string) => number
  } {
    const reads = new Map<string, number>()
    // eslint-disable-next-line no-restricted-syntax -- a stub of the one call used
    const client = {
      getUserId: () => null,
      getPresence: (userId: string) => {
        reads.set(userId, (reads.get(userId) ?? 0) + 1)
        return Promise.resolve({ status_msg: '' })
      }
    } as unknown as MatrixClient
    return {
      presence: new MatrixPresence(client),
      reads: userId => reads.get(userId) ?? 0
    }
  }

  it('reads again only the people still shown somewhere', async () => {
    jest.useFakeTimers()
    const { presence, reads } = countingClient()
    const stop = presence.subscribe(() => undefined)
    const unfocus = presence.subscribeFocus()
    const unshowBob = presence.subscribeShown('@bob:localhost')
    const unshowBobAgain = presence.subscribeShown('@bob:localhost')
    await presence.fetchStatus('@bob:localhost')
    // Read once but never shown: never read again
    await presence.fetchStatus('@carol:localhost')

    await jest.advanceTimersByTimeAsync(15_000)
    expect(reads('@bob:localhost')).toBe(2)
    expect(reads('@carol:localhost')).toBe(1)

    unshowBob()
    await jest.advanceTimersByTimeAsync(15_000)
    expect(reads('@bob:localhost')).toBe(3)

    unshowBobAgain()
    await jest.advanceTimersByTimeAsync(60_000)
    expect(reads('@bob:localhost')).toBe(3)
    unfocus()
    stop()
  })

  it('keeps reading someone shown again, past the twenty shown last', async () => {
    jest.useFakeTimers()
    const { presence, reads } = countingClient()
    const stop = presence.subscribe(() => undefined)
    const unfocus = presence.subscribeFocus()
    const unshows = [presence.subscribeShown('@bob:localhost')]
    for (let i = 0; i < 20; i += 1) {
      unshows.push(presence.subscribeShown(`@user${String(i)}:localhost`))
    }
    unshows.push(presence.subscribeShown('@bob:localhost'))

    await jest.advanceTimersByTimeAsync(15_000)
    expect(reads('@bob:localhost')).toBe(1)
    expect(reads('@user0:localhost')).toBe(0)
    for (const unshow of unshows) unshow()
    unfocus()
    stop()
  })

  it('reads every minute while no tab has the focus', async () => {
    jest.useFakeTimers()
    const { presence, reads } = countingClient()
    const stop = presence.subscribe(() => undefined)
    const unshow = presence.subscribeShown('@bob:localhost')

    await jest.advanceTimersByTimeAsync(60_000)
    expect(reads('@bob:localhost')).toBe(1)

    const unfocus = presence.subscribeFocus()
    await jest.advanceTimersByTimeAsync(30_000)
    expect(reads('@bob:localhost')).toBe(3)
    unfocus()
    unshow()
    stop()
  })
})

/*
 * #1255: the second status change in a row hung for several seconds. Synapse
 * rate-limits presence (rc_presence) and says when to come back: the screen
 * must not wait for that, the change is shown at once and sent when allowed.
 */
describe('MatrixPresence.saveStatus under the presence rate limit (#1255)', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  function limitedFor(ms: number): {
    presence: MatrixPresence
    sent: unknown[]
  } {
    const sent: unknown[] = []
    let first = true
    // eslint-disable-next-line no-restricted-syntax -- a stub of the one call used
    const client = {
      setPresence: (body: unknown) => {
        if (first) {
          first = false
          return Promise.reject(
            new MatrixError(
              { errcode: 'M_LIMIT_EXCEEDED', retry_after_ms: ms },
              429
            )
          )
        }
        sent.push(body)
        return Promise.resolve()
      }
    } as unknown as MatrixClient
    return { presence: new MatrixPresence(client), sent }
  }

  it('answers at once when the server asks to come back in 8 s', async () => {
    const { presence } = limitedFor(8000)
    let settled = false
    void presence.saveStatus('Back at 3').then(() => {
      settled = true
    })

    await jest.advanceTimersByTimeAsync(500)

    expect(settled).toBe(true)
  })

  it('still sends the status once the server allows it', async () => {
    const { presence, sent } = limitedFor(8000)
    void presence.saveStatus('Back at 3')

    await jest.advanceTimersByTimeAsync(9000)

    expect(sent).toEqual([{ presence: 'online', status_msg: 'Back at 3' }])
  })
})
