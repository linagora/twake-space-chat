/** @jest-environment jsdom */
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'

import { probeWorkerOnShow } from './deadWorker'
import { type SharedSessionControl } from './matrixWorker'
import { reloadPage } from './reloadPage'
import { readWorkerGeneration } from './workerGeneration'

jest.mock('./reloadPage', () => ({ reloadPage: jest.fn() }))

const account: MatrixCredentials = {
  homeserverUrl: 'https://matrix.test',
  userId: '@me:matrix.test',
  deviceId: 'D',
  accessToken: 't'
}

const never = (): Promise<never> => new Promise(() => undefined)

function control(
  running: () => Promise<MatrixCredentials[]>,
  probe: () => Promise<boolean> = never
): {
  control: SharedSessionControl
  running: jest.Mock
  probe: jest.Mock
} {
  const spy = jest.fn(running)
  const probeSpy = jest.fn(probe)
  return {
    running: spy,
    probe: probeSpy,
    control: {
      attach: () => Promise.resolve(),
      running: spy,
      prepare: () => Promise.resolve(),
      start: () => never(),
      subscribeEvents: () => () => undefined,
      markActive: () => Promise.resolve(),
      probe: probeSpy,
      stopAll: () => Promise.resolve()
    }
  }
}

let visibility: DocumentVisibilityState
let added: [EventTarget, string, EventListener][]

function watch(
  running: () => Promise<MatrixCredentials[]>
): ReturnType<typeof control> {
  const fake = control(running)
  probeWorkerOnShow(fake.control, () => [account], jest.fn())
  return fake
}

async function pass(ms: number): Promise<void> {
  await jest.advanceTimersByTimeAsync(ms)
}

const generation = (): number => readWorkerGeneration(localStorage)

beforeEach(() => {
  jest.useFakeTimers()
  localStorage.clear()
  sessionStorage.clear()
  jest.mocked(reloadPage).mockClear()
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility
  })
  global.fetch = jest.fn(() => Promise.resolve({ ok: true } as Response))
  added = []
  for (const target of [window, document]) {
    const add = target.addEventListener.bind(target)
    jest
      .spyOn(target, 'addEventListener')
      .mockImplementation((type: string, listener: unknown, ...rest) => {
        added.push([target, type, listener as EventListener])
        add(type, listener as EventListener, ...(rest as []))
      })
  }
})

afterEach(() => {
  for (const [target, type, listener] of added) {
    target.removeEventListener(type, listener)
  }
  jest.restoreAllMocks()
  jest.clearAllTimers()
  jest.useRealTimers()
})

describe('the tab notices a dead shared worker', () => {
  it('recovers when the page becomes visible again', async () => {
    watch(never)

    document.dispatchEvent(new Event('visibilitychange'))
    await pass(30_000)

    expect(generation()).toBe(1)
    expect(reloadPage).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['the window gets the focus', window, 'focus'],
    ['the network comes back', window, 'online'],
    ['the page is shown from the cache', window, 'pageshow']
  ] as const)('recovers when %s', async (_name, target, type) => {
    watch(never)

    target.dispatchEvent(new Event(type))
    await pass(30_000)

    expect(generation()).toBe(1)
    expect(reloadPage).toHaveBeenCalledTimes(1)
  })

  it('recovers with no event at all while the page stays visible', async () => {
    watch(never)

    await pass(60_000 + 30_000)

    expect(generation()).toBe(1)
    expect(reloadPage).toHaveBeenCalledTimes(1)
  })

  it('recovers again when the next worker dies hours later in the same tab', async () => {
    watch(never)
    window.dispatchEvent(new Event('focus'))
    await pass(30_000)
    expect(reloadPage).toHaveBeenCalledTimes(1)

    visibility = 'hidden'
    await pass(3 * 60 * 60_000)
    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    await pass(30_000)

    expect(generation()).toBe(2)
    expect(reloadPage).toHaveBeenCalledTimes(2)
  })

  it('reloads once in ten minutes when no worker ever answers', async () => {
    watch(never)

    await pass(9 * 60_000)

    expect(generation()).toBe(1)
    expect(reloadPage).toHaveBeenCalledTimes(1)
  })

  it('recovers while the connection to the homeserver hangs', async () => {
    global.fetch = jest.fn((input: RequestInfo | URL) =>
      input === `${account.homeserverUrl}/_matrix/client/versions`
        ? never()
        : Promise.resolve({ ok: true } as Response)
    )
    watch(never)

    window.dispatchEvent(new Event('focus'))
    await pass(30_000)

    expect(reloadPage).toHaveBeenCalledTimes(1)
  })

  it('does not reload a page that could not load the app again', async () => {
    global.fetch = jest.fn(() => Promise.reject(new TypeError('offline')))
    watch(never)

    window.dispatchEvent(new Event('focus'))
    await pass(50_000)

    expect(reloadPage).not.toHaveBeenCalled()
    expect(generation()).toBe(0)
  })

  it('does not wait for the stop of a worker that answers nothing', async () => {
    const fake = watch(never)
    const stopAll = jest.fn(never)
    fake.control.stopAll = stopAll

    window.dispatchEvent(new Event('focus'))
    await pass(16_000)

    expect(stopAll).toHaveBeenCalledTimes(1)
    expect(reloadPage).toHaveBeenCalledTimes(1)
  })

  it('checks nothing while the page is hidden', async () => {
    const { running } = watch(never)
    visibility = 'hidden'

    await pass(5 * 60_000)

    expect(running).not.toHaveBeenCalled()
    expect(reloadPage).not.toHaveBeenCalled()
    expect(generation()).toBe(0)
  })

  it('leaves a live worker alone', async () => {
    const { running } = watch(() => Promise.resolve([account]))

    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
    await pass(2 * 60_000)

    expect(running).toHaveBeenCalled()
    expect(reloadPage).not.toHaveBeenCalled()
    expect(generation()).toBe(0)
  })

  it('probes once when two events come while a probe is pending', async () => {
    const { running } = watch(never)

    document.dispatchEvent(new Event('visibilitychange'))
    document.dispatchEvent(new Event('visibilitychange'))
    await pass(1000)

    expect(running).toHaveBeenCalledTimes(1)
  })

  it('tells the page a store closed when the worker lacks one of its accounts', async () => {
    const other = { ...account, userId: '@other:matrix.test' }
    const onStoreClosed = jest.fn()
    const { control: fake } = control(() => Promise.resolve([account]))
    probeWorkerOnShow(fake, () => [account, other], onStoreClosed)

    window.dispatchEvent(new Event('focus'))
    await pass(1000)

    expect(onStoreClosed).toHaveBeenCalledTimes(1)
    expect(reloadPage).not.toHaveBeenCalled()
  })

  it('probes again on a later event once the first probe is over', async () => {
    const { running } = watch(() => Promise.resolve([account]))

    window.dispatchEvent(new Event('focus'))
    await pass(1000)
    window.dispatchEvent(new Event('focus'))
    await pass(1000)

    expect(running).toHaveBeenCalledTimes(2)
  })

  it('asks the worker itself whether it lives when it gives no list', async () => {
    const fake = control(never, () => Promise.resolve(true))
    probeWorkerOnShow(fake.control, () => [account], jest.fn())

    window.dispatchEvent(new Event('focus'))
    await pass(30_000)

    expect(fake.probe).toHaveBeenCalledWith(account.homeserverUrl)
    expect(reloadPage).not.toHaveBeenCalled()
  })

  it('tells the page a store closed when the worker runs another account only', async () => {
    const other = { ...account, userId: '@other:matrix.test' }
    const onStoreClosed = jest.fn()
    const { control: fake } = control(() => Promise.resolve([other]))
    probeWorkerOnShow(fake, () => [account], onStoreClosed)

    window.dispatchEvent(new Event('focus'))
    await pass(1000)

    expect(onStoreClosed).toHaveBeenCalledTimes(1)
  })

  it('leaves the page alone when the worker runs all its accounts', async () => {
    const other = { ...account, userId: '@other:matrix.test' }
    const onStoreClosed = jest.fn()
    const { control: fake } = control(() => Promise.resolve([other, account]))
    probeWorkerOnShow(fake, () => [account, other], onStoreClosed)

    window.dispatchEvent(new Event('focus'))
    await pass(1000)

    expect(onStoreClosed).not.toHaveBeenCalled()
    expect(reloadPage).not.toHaveBeenCalled()
  })
})
