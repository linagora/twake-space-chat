import { type Diagnostics } from '@/application/ports/Diagnostics'

/** The quota the browser had left, as a class; `unknown` when it does not say. */
type StorageLeft = 'under_1g' | 'under_5g' | 'under_20g' | 'more' | 'unknown'

const GIB = 1024 ** 3

/** How much of the quota is left, as a class: the amounts never leave. */
async function readStorageLeft(
  storage: StorageManager | undefined
): Promise<StorageLeft> {
  try {
    const { quota, usage } = (await storage?.estimate()) ?? {}
    if (quota === undefined || usage === undefined) return 'unknown'
    const left = quota - usage
    if (left < GIB) return 'under_1g'
    if (left < 5 * GIB) return 'under_5g'
    return left < 20 * GIB ? 'under_20g' : 'more'
    // eslint-disable-next-line no-restricted-syntax -- expected: a browser that cannot estimate says nothing
  } catch {
    return 'unknown'
  }
}

/**
 * Tells when the browser closes the IndexedDB of the origin under the
 * running Matrix client (chat-ng, 2026-11-21: every send failed until a
 * reload, and nothing noticed).
 *
 * How: holds a connection to a small database of its own, never the keys
 * store itself (a second connection there would block its upgrades and its
 * deletion). A closure by the browser hits every connection of the origin
 * and fires `close` on each (measured on Chrome 156, page and shared
 * worker); a normal `close()` fires nothing. On that event, once: `onClosed`
 * first, then a report `keys-store-closed` with the storage left as a class.
 * After it the watch is over: watch again for the next closure.
 *
 * Used by: matrixWorker (the shared worker), session.tsx (the page, where it
 * runs the client itself).
 *
 * @returns stops the watch: nothing is told after it.
 */
export function watchKeysStore(deps: {
  indexedDB: IDBFactory
  storage: StorageManager | undefined
  diagnostics: Diagnostics
  /** The browser closed the store: called once. */
  onClosed: () => void
}): () => void {
  const report = async (): Promise<void> => {
    deps.diagnostics.report(new Error('keys store closed'), {
      // `worker` from the page too: one issue wherever the client runs
      area: 'worker',
      operation: 'keys-store-closed',
      cause: { storageLeft: await readStorageLeft(deps.storage) }
    })
  }
  let isOver = false
  let connection: IDBDatabase | null = null
  const request = deps.indexedDB.open('twake-chat-keys-store-watch')
  request.onsuccess = () => {
    connection = request.result
    // Stopped while it opened
    if (isOver) connection.close()
    connection.onclose = () => {
      if (isOver) return
      isOver = true
      deps.onClosed()
      void report()
    }
  }
  return () => {
    isOver = true
    connection?.close()
  }
}
