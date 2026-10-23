/** @jest-environment jsdom */
import { holdStoreLock } from './storeLock'

interface Holder {
  mode: LockMode
  steal: () => void
}

/**
 * Web Locks with `ifAvailable`, `steal` and the shared mode, as the store
 * lock asks them; a request that waits is tried again.
 */
function fakeLocks(): Pick<LockManager, 'request'> {
  const held = new Map<string, Holder[]>()
  const request = (
    name: string,
    options: LockOptions,
    callback: (lock: Lock | null) => unknown
  ): Promise<unknown> => {
    const mode = options.mode ?? 'exclusive'
    const holders = held.get(name) ?? []
    const isFree =
      holders.length === 0 ||
      (mode === 'shared' && holders.every(other => other.mode === 'shared'))
    if (!isFree && !options.steal) {
      if (options.ifAvailable) return Promise.resolve(callback(null))
      // Waits its turn, as the browser queues it
      return new Promise(resolve => setTimeout(resolve, 0)).then(() =>
        request(name, options, callback)
      )
    }
    if (options.steal) {
      holders.forEach(other => {
        other.steal()
      })
      held.set(name, [])
    }
    return new Promise((resolve, reject) => {
      const holder: Holder = {
        mode,
        steal: () => {
          reject(new Error('AbortError'))
        }
      }
      held.set(name, [...(held.get(name) ?? []), holder])
      void (async () => {
        const value: unknown = await callback({ name, mode })
        held.set(
          name,
          (held.get(name) ?? []).filter(other => other !== holder)
        )
        resolve(value)
      })()
    })
  }
  return { request: request as LockManager['request'] }
}

const ALICE = { homeserverUrl: 'https://hs.example', userId: '@alice:example' }

describe('holdStoreLock', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: fakeLocks()
    })
  })

  it('keeps out an owner of the same account', async () => {
    const first = await holdStoreLock(ALICE, { ifAvailable: true }, jest.fn())

    expect(first).not.toBe(null)
    expect(await holdStoreLock(ALICE, { ifAvailable: true }, jest.fn())).toBe(
      null
    )
  })

  it('keeps out a build that holds the lock of the homeserver alone', async () => {
    // An older build names the lock after the homeserver only
    void navigator.locks.request(
      `twake-chat:${ALICE.homeserverUrl}`,
      {},
      () => new Promise(() => undefined)
    )

    expect(await holdStoreLock(ALICE, { ifAvailable: true }, jest.fn())).toBe(
      null
    )
  })

  it('keeps out a build that holds the lock of the account alone, and frees the other', async () => {
    let releaseAccount = (): void => undefined
    void navigator.locks.request(
      `twake-chat:${ALICE.userId}`,
      {},
      () =>
        new Promise<void>(resolve => {
          releaseAccount = resolve
        })
    )

    expect(await holdStoreLock(ALICE, { ifAvailable: true }, jest.fn())).toBe(
      null
    )

    releaseAccount()
    await new Promise(resolve => setTimeout(resolve, 0))
    // The lock of the homeserver was given back: both are free again
    expect(
      await holdStoreLock(ALICE, { ifAvailable: true }, jest.fn())
    ).not.toBe(null)
  })

  it('tells the owner once when another one steals the store', async () => {
    const onLost = jest.fn()
    await holdStoreLock(ALICE, { ifAvailable: true }, onLost)

    const thief = await holdStoreLock(ALICE, { steal: true }, jest.fn())
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(thief).not.toBe(null)
    expect(onLost).toHaveBeenCalledTimes(1)
  })

  it('gives the lock of the homeserver back when a later build steals the account', async () => {
    const onLost = jest.fn()
    await holdStoreLock(ALICE, { ifAvailable: true }, onLost)

    // A later build steals the lock of the account alone
    void navigator.locks.request(
      `twake-chat:${ALICE.userId}`,
      { steal: true },
      () => new Promise(() => undefined)
    )
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(onLost).toHaveBeenCalledTimes(1)
    expect(
      await navigator.locks.request(
        `twake-chat:${ALICE.homeserverUrl}`,
        { ifAvailable: true },
        lock => lock !== null
      )
    ).toBe(true)
  })

  it('lets two accounts of one homeserver run side by side', async () => {
    const onLost = jest.fn()
    const second = { ...ALICE, userId: '@second:example' }

    expect(await holdStoreLock(ALICE, { ifAvailable: true }, onLost)).not.toBe(
      null
    )
    expect(
      await holdStoreLock(second, { ifAvailable: true }, jest.fn())
    ).not.toBe(null)
    expect(onLost).not.toHaveBeenCalled()
  })

  it('takes the store from a build of before, which held the homeserver alone', async () => {
    let lost = false
    void navigator.locks
      .request(
        `twake-chat:${ALICE.homeserverUrl}`,
        {},
        () => new Promise(() => undefined)
      )
      .catch(() => {
        lost = true
      })

    const held = await holdStoreLock(ALICE, { steal: true }, jest.fn())
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(held).not.toBe(null)
    expect(lost).toBe(true)
  })

  it('gives both locks back at release', async () => {
    const first = await holdStoreLock(ALICE, { ifAvailable: true }, jest.fn())
    first?.release()
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(
      await holdStoreLock(ALICE, { ifAvailable: true }, jest.fn())
    ).not.toBe(null)
  })
})
