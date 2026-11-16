import { MatrixError, type MatrixClient } from 'matrix-js-sdk'

import { MatrixPresence } from './MatrixPresence'

const limited = (retryAfterMs = 1): MatrixError =>
  new MatrixError(
    { errcode: 'M_LIMIT_EXCEEDED', retry_after_ms: retryAfterMs },
    429
  )

interface Sent {
  presence: string
  status_msg: string
}

/**
 * A client whose setPresence answers `outcomes` in turn (an error rejects),
 * then works; it records every body. The server says `serverStatus`.
 */
function fakeClient(
  outcomes: (MatrixError | 'ok')[],
  serverStatus = 'Server'
): { presence: MatrixPresence; sent: Sent[] } {
  const sent: Sent[] = []
  // eslint-disable-next-line no-restricted-syntax -- a stub of the calls used
  const client = {
    getUserId: () => '@me:x',
    getPresence: () => Promise.resolve({ status_msg: serverStatus }),
    setPresence: (body: Sent) => {
      sent.push(body)
      const outcome = outcomes[sent.length - 1] ?? 'ok'
      return outcome === 'ok' ? Promise.resolve() : Promise.reject(outcome)
    }
  } as unknown as MatrixClient
  return { presence: new MatrixPresence(client), sent }
}

// #1255: a rate-limited status is taken as saved at once and sent again in
// the background; the screen never waits for retry_after.
describe('MatrixPresence.saveStatus, rate limit (#1255)', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('answers ok at once on a 429 and sends the status again in the background', async () => {
    const { presence, sent } = fakeClient([limited(5000)])

    expect(await presence.saveStatus('Away')).toEqual({ ok: true })
    expect(sent).toHaveLength(1)

    await jest.advanceTimersByTimeAsync(5000)
    expect(sent.map(body => body.status_msg)).toEqual(['Away', 'Away'])
  })

  it('never waits more than 10 s between two tries', async () => {
    const { presence, sent } = fakeClient([limited(600_000)])
    await presence.saveStatus('Away')

    await jest.advanceTimersByTimeAsync(9_000)
    expect(sent).toHaveLength(1)
    await jest.advanceTimersByTimeAsync(1_000)
    expect(sent).toHaveLength(2)
  })

  it('tries 3 more times in the background, then tells the status of the server', async () => {
    const { presence, sent } = fakeClient([
      limited(),
      limited(),
      limited(),
      limited()
    ])
    const heard: unknown[][] = []
    const stop = presence.subscribe((userId, status) => {
      heard.push([userId, status])
    })
    // The keep-online PUT of the subscription is not the save
    await jest.advanceTimersByTimeAsync(0)
    sent.length = 0
    await presence.saveStatus('Away')

    await jest.advanceTimersByTimeAsync(5_000)

    expect(sent).toHaveLength(4)
    expect(heard).toContainEqual(['@me:x', 'Server'])
    stop()
  })

  it('does not say a refusal other than a rate limit was saved', async () => {
    const { presence } = fakeClient([
      new MatrixError({ errcode: 'M_FORBIDDEN' }, 403)
    ])

    expect((await presence.saveStatus('Away')).ok).toBe(false)
  })

  it('keeps the waiting status when the user is said online again', async () => {
    const { presence, sent } = fakeClient([limited(5000)], 'Old')
    await presence.saveStatus('Pending')
    sent.length = 0

    const stop = presence.subscribe(() => undefined)
    await jest.advanceTimersByTimeAsync(0)

    expect(sent.map(body => body.status_msg)).toEqual(['Pending'])
    stop()
  })

  it('sends a newer status in place of the one waiting', async () => {
    const { presence, sent } = fakeClient([limited(5000), 'ok'])
    await presence.saveStatus('First')
    await presence.saveStatus('Second')

    await jest.advanceTimersByTimeAsync(20_000)

    expect(sent.map(body => body.status_msg)).toEqual(['First', 'Second'])
  })

  it('sends the status_msg on every PUT, an empty one to clear it', async () => {
    const { presence, sent } = fakeClient([limited(1000)])
    await presence.saveStatus(null)
    await jest.advanceTimersByTimeAsync(1000)

    expect(sent.map(body => body.status_msg)).toEqual(['', ''])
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
      return null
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
