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
    stop()
  })
})
