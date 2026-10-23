/** @jest-environment jsdom */
import { holdStoreLock } from './storeLock'

interface Holder {
  steal: () => void
}

/** Web Locks with `ifAvailable` and `steal`, as the store lock asks them. */
function fakeLocks(): Pick<LockManager, 'request'> {
  const held = new Map<string, Holder>()
  const request = (
    name: string,
    options: LockOptions,
    callback: (lock: Lock | null) => unknown
  ): Promise<unknown> => {
    const current = held.get(name)
    if (current && options.ifAvailable) {
      return Promise.resolve(callback(null))
    }
    if (current && !options.steal) {
      return Promise.reject(new Error('the fake does not queue'))
    }
    current?.steal()
    return new Promise((resolve, reject) => {
      const holder = {
        steal: () => {
          reject(new Error('AbortError'))
        }
      }
      held.set(name, holder)
      void (async () => {
        const value: unknown = await callback({ name, mode: 'exclusive' })
        if (held.get(name) === holder) held.delete(name)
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

  it('gives both locks back at release', async () => {
    const first = await holdStoreLock(ALICE, { ifAvailable: true }, jest.fn())
    first?.release()
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(
      await holdStoreLock(ALICE, { ifAvailable: true }, jest.fn())
    ).not.toBe(null)
  })
})
