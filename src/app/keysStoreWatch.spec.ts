import { forceCloseDatabase, IDBFactory } from 'fake-indexeddb'

import { InMemoryDiagnostics } from '@/adapters/memory/InMemoryDiagnostics'
import { type Diagnostics } from '@/application/ports/Diagnostics'

// chat-ng, 2026-11-21, evening: the browser closed the IndexedDB of the app
// under the running shared worker, and the worker never noticed: it went on
// syncing while every send failed, until the user reloaded. Measured on
// Chrome 156: every connection of the origin gets a `close` event within
// ~20 ms, in a page and in a shared worker. The watcher holds a connection of
// its own and, when the browser closes it, tells its owner (which repairs the
// app) and reports it, once, with how much storage was left as a coarse
// class: what closes the store is not known, a full disk is suspected.
//
// The closure is the one of fake-indexeddb (`forceCloseDatabase`: the closing
// steps of the spec with the forced flag, which fire `close`), on the
// connection the watcher opened through the factory it is given.

type WatchKeysStore = (deps: {
  indexedDB: IDBFactory
  storage: StorageManager | undefined
  diagnostics: Diagnostics
  /** The browser closed the store: called once. */
  onClosed: () => void
}) => () => void

// The module is not written yet: loaded by its path until it is, then a
// plain import replaces this helper
const watchKeysStore: WatchKeysStore = deps =>
  jest
    .requireActual<{ watchKeysStore: WatchKeysStore }>('./keysStoreWatch')
    .watchKeysStore(deps)

const GB = 1024 ** 3
const QUOTA = 100 * GB

/** A browser that says how much of its quota is left. */
const left = (bytes: number): unknown => ({
  estimate: () => Promise.resolve({ quota: QUOTA, usage: QUOTA - bytes })
})

const until = async (isTrue: () => boolean): Promise<void> => {
  for (let waited = 0; waited < 1000 && !isTrue(); waited += 5) {
    await new Promise(resolve => setTimeout(resolve, 5))
  }
}

/** Long enough for a report that should not come to have come. */
const settle = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 50))

interface Watched {
  diagnostics: InMemoryDiagnostics
  onClosed: jest.Mock
  stop: () => void
  /** The browser closes the connection the watcher holds, as in the incident. */
  closeStore: () => void
}

/**
 * A watcher started, its connection open. `storage` as given, `undefined`
 * too (a browser without the API); 50 GiB left when not given at all.
 */
async function watch(...given: [storage?: unknown]): Promise<Watched> {
  const storage = given.length > 0 ? given[0] : left(50 * GB)
  const indexedDB = new IDBFactory()
  const open = jest.spyOn(indexedDB, 'open')
  const diagnostics = new InMemoryDiagnostics()
  const onClosed = jest.fn()
  const stop = watchKeysStore({
    indexedDB,
    storage: storage as StorageManager | undefined,
    diagnostics,
    onClosed
  })
  const requests = (): IDBOpenDBRequest[] =>
    open.mock.results.map(each => each.value as IDBOpenDBRequest)
  await until(
    () =>
      requests().length > 0 &&
      requests().every(each => each.readyState === 'done')
  )
  // Without a connection of its own the watcher would see no closure
  expect(requests().map(each => each.readyState)).toContain('done')
  return {
    diagnostics,
    onClosed,
    stop,
    closeStore: () => {
      for (const request of requests()) {
        forceCloseDatabase(request.result as never)
      }
    }
  }
}

describe('the watch of the keys store', () => {
  it('says nothing while the store stays open', async () => {
    const { diagnostics, onClosed } = await watch()

    await settle()

    expect(diagnostics.reports).toEqual([])
    expect(onClosed).not.toHaveBeenCalled()
  })

  it('tells its owner, once, that the browser closed the store', async () => {
    const { onClosed, closeStore } = await watch()

    closeStore()
    await until(() => onClosed.mock.calls.length > 0)
    await settle()

    expect(onClosed).toHaveBeenCalledTimes(1)
  })

  it('tells its owner even when the browser cannot estimate its storage', async () => {
    const { onClosed, closeStore } = await watch({
      estimate: () => Promise.reject(new Error('not allowed'))
    })

    closeStore()
    await until(() => onClosed.mock.calls.length > 0)

    expect(onClosed).toHaveBeenCalledTimes(1)
  })

  it('reports the closure once, as a failure of the keys store', async () => {
    const { diagnostics, closeStore } = await watch()

    closeStore()
    await until(() => diagnostics.reports.length > 0)
    await settle()

    expect(diagnostics.reports).toHaveLength(1)
    expect(diagnostics.reports[0]?.context).toMatchObject({
      area: 'worker',
      operation: 'keys-store-closed'
    })
    // What is not an Error never reaches the error reporting of the page
    expect(diagnostics.reports[0]?.error).toBeInstanceOf(Error)
  })

  it('never tells one closure twice', async () => {
    const { diagnostics, onClosed, closeStore } = await watch()

    closeStore()
    closeStore()
    await until(() => diagnostics.reports.length > 0)
    closeStore()
    await settle()

    expect(diagnostics.reports).toHaveLength(1)
    expect(onClosed).toHaveBeenCalledTimes(1)
  })

  it('says nothing once the session stopped normally', async () => {
    const { diagnostics, onClosed, stop, closeStore } = await watch()

    stop()
    closeStore()
    await settle()

    expect(diagnostics.reports).toEqual([])
    expect(onClosed).not.toHaveBeenCalled()
  })

  // Far from the edges: the need fixes neither GB against GiB nor which side
  // an edge falls on. 11.7 and 39 are what the machine of the incident had
  // left, at the failure and 15 minutes later.
  it.each([
    [0.4, 'under_1g'],
    [3, 'under_5g'],
    [11.7, 'under_20g'],
    [39, 'more']
  ])(
    'says that %s GiB of storage was left as %s',
    async (gigabytes, storageLeft) => {
      const { diagnostics, closeStore } = await watch(left(gigabytes * GB))

      closeStore()
      await until(() => diagnostics.reports.length > 0)

      expect(diagnostics.reports[0]?.context.cause).toMatchObject({
        storageLeft
      })
    }
  )

  it.each<[string, unknown]>([
    ['has no storage API', undefined],
    ['cannot estimate its storage', {}],
    [
      'fails to estimate its storage',
      { estimate: () => Promise.reject(new Error('not allowed')) }
    ],
    ['estimates nothing', { estimate: () => Promise.resolve({}) }]
  ])(
    'still reports the closure, storage unknown, when the browser %s',
    async (_case, storage) => {
      const { diagnostics, closeStore } = await watch(storage)

      closeStore()
      await until(() => diagnostics.reports.length > 0)
      await settle()

      expect(diagnostics.reports).toHaveLength(1)
      expect(diagnostics.reports[0]?.context).toMatchObject({
        area: 'worker',
        operation: 'keys-store-closed',
        cause: { storageLeft: 'unknown' }
      })
    }
  )

  it('never sends the amounts themselves: the class alone leaves', async () => {
    const { diagnostics, closeStore } = await watch({
      estimate: () => Promise.resolve({ quota: 10740123456, usage: 8123456789 })
    })

    closeStore()
    await until(() => diagnostics.reports.length > 0)

    expect(diagnostics.reports).toHaveLength(1)
    const [report] = diagnostics.reports
    expect(report?.context.cause).toMatchObject({ storageLeft: 'under_5g' })
    expect(
      JSON.stringify([(report?.error as Error).message, report?.context])
    ).not.toMatch(/\d{4}/)
  })
})
