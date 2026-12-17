import { SlidingSync, SlidingSyncEvent } from 'matrix-js-sdk/lib/sliding-sync'

import { SYNC_STALL_MS, watchSync } from './syncWatch'

const POLL_MS = 20_000
const ROOM = '!room:hs.test'

interface Server {
  answers: 'in-time' | 'never' | 'offline'
  withRoom: boolean
  requests: number
}

function slidingSyncOn(server: Server): SlidingSync {
  let pos = 0
  const client = {
    slidingSync: (_body: unknown, _base: unknown, signal?: AbortSignal) => {
      server.requests += 1
      return new Promise((resolve, reject) => {
        signal?.addEventListener('abort', () => {
          const aborted = new Error('aborted')
          aborted.name = 'AbortError'
          reject(aborted)
        })
        if (server.answers === 'never') return
        if (server.answers === 'offline') {
          const offline = new Error('Failed to fetch')
          offline.name = 'ConnectionError'
          reject(offline)
          return
        }
        setTimeout(() => {
          pos += 1
          resolve({
            pos: String(pos),
            lists: {},
            rooms: server.withRoom ? { [ROOM]: { timeline: [] } } : {},
            extensions: {}
          })
        }, POLL_MS)
      })
    }
  }
  return new SlidingSync(
    'https://hs.test',
    new Map([['rooms', { ranges: [[0, 9]] }]]),
    {},
    client as never,
    30_000
  )
}

function runLoop(sync: SlidingSync): void {
  sync.start().catch(() => undefined)
}

const later = async (ms: number): Promise<void> => {
  await jest.advanceTimersByTimeAsync(ms)
}

const frozenFor = (ms: number): void => {
  jest.setSystemTime(Date.now() + ms)
}

let server: Server
beforeEach(() => {
  jest.useFakeTimers()
  server = { answers: 'in-time', withRoom: false, requests: 0 }
})
afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})

describe('the watch of the sliding sync', () => {
  it('waits longer than a long poll, its buffer and a margin', () => {
    expect(SYNC_STALL_MS).toBeGreaterThanOrEqual(30_000 + 10_000 + 30_000)
    expect(SYNC_STALL_MS).toBeLessThanOrEqual(5 * 60_000)
  })

  it('tells that the loop ended when reading a response threw', async () => {
    server.withRoom = true
    const sync = slidingSyncOn(server)
    sync.on(SlidingSyncEvent.RoomData, () => {
      throw new TypeError('cannot read')
    })
    const stopped = jest.fn()
    watchSync(sync, stopped)

    runLoop(sync)
    await later(POLL_MS + 1)

    expect(stopped).toHaveBeenCalledTimes(1)
    expect(stopped).toHaveBeenCalledWith('loop-ended')
  })

  it('tells that no response came for too long', async () => {
    server.answers = 'never'
    const sync = slidingSyncOn(server)
    const stopped = jest.fn()
    watchSync(sync, stopped)

    runLoop(sync)
    await later(SYNC_STALL_MS - 1000)
    expect(stopped).not.toHaveBeenCalled()

    await later(2000)
    expect(stopped).toHaveBeenCalledTimes(1)
    expect(stopped).toHaveBeenCalledWith('no-response')
  })

  it('tells it once, however long the sync stays stopped', async () => {
    server.answers = 'never'
    const sync = slidingSyncOn(server)
    const stopped = jest.fn()
    watchSync(sync, stopped)

    runLoop(sync)
    await later(10 * SYNC_STALL_MS)

    expect(stopped).toHaveBeenCalledTimes(1)
  })

  it('says nothing while responses keep coming, for hours', async () => {
    const sync = slidingSyncOn(server)
    const stopped = jest.fn()
    watchSync(sync, stopped)

    runLoop(sync)
    await later(3 * 3600_000)

    expect(server.requests).toBeGreaterThan(100)
    expect(stopped).not.toHaveBeenCalled()
  })

  it('says nothing when the client stops the sync (sign-out, replaced)', async () => {
    const sync = slidingSyncOn(server)
    const stopped = jest.fn()
    watchSync(sync, stopped)
    runLoop(sync)
    await later(POLL_MS + 1)

    sync.stop()
    await later(10 * SYNC_STALL_MS)

    expect(stopped).not.toHaveBeenCalled()
  })

  it('says nothing once it is itself stopped', async () => {
    server.answers = 'never'
    const sync = slidingSyncOn(server)
    const stopped = jest.fn()
    const unwatch = watchSync(sync, stopped)
    runLoop(sync)

    unwatch()
    await later(10 * SYNC_STALL_MS)

    expect(stopped).not.toHaveBeenCalled()
  })

  it('says nothing while offline: the SDK keeps asking, every 5 s', async () => {
    server.answers = 'offline'
    const sync = slidingSyncOn(server)
    const stopped = jest.fn()
    watchSync(sync, stopped)
    jest.spyOn(console, 'error').mockImplementation(() => undefined)

    runLoop(sync)
    await later(10 * SYNC_STALL_MS)

    expect(server.requests).toBeGreaterThan(100)
    expect(stopped).not.toHaveBeenCalled()
  })

  it('says nothing when a frozen tab wakes up, the loop not yet run', async () => {
    server.answers = 'never'
    const sync = slidingSyncOn(server)
    const stopped = jest.fn()
    watchSync(sync, stopped)
    runLoop(sync)

    frozenFor(10 * 60_000)
    await later(10_000)

    expect(stopped).not.toHaveBeenCalled()
  })

  it('still tells a stall that lasts after the tab woke up', async () => {
    server.answers = 'never'
    const sync = slidingSyncOn(server)
    const stopped = jest.fn()
    watchSync(sync, stopped)
    runLoop(sync)
    frozenFor(10 * 60_000)
    await later(10_000)

    await later(SYNC_STALL_MS - 1000)
    expect(stopped).not.toHaveBeenCalled()

    await later(2000)
    expect(stopped).toHaveBeenCalledTimes(1)
    expect(stopped).toHaveBeenCalledWith('no-response')
  })

  it('still tells a stall when a busy thread delays a check by 10 s', async () => {
    server.answers = 'never'
    const sync = slidingSyncOn(server)
    const stopped = jest.fn()
    watchSync(sync, stopped)
    runLoop(sync)
    await later(SYNC_STALL_MS - 10_000)
    expect(stopped).not.toHaveBeenCalled()

    frozenFor(10_000)
    await later(10_000)

    expect(stopped).toHaveBeenCalledWith('no-response')
  })

  it('says nothing when the loop ends after it is itself stopped', async () => {
    server.withRoom = true
    const sync = slidingSyncOn(server)
    sync.on(SlidingSyncEvent.RoomData, () => {
      throw new TypeError('cannot read')
    })
    const stopped = jest.fn()
    const unwatch = watchSync(sync, stopped)
    runLoop(sync)

    unwatch()
    await later(POLL_MS + 1)

    expect(stopped).not.toHaveBeenCalled()
  })
})
