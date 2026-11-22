import { type Diagnostics } from '@/application/ports/Diagnostics'

import { withTimeout } from './deadWorker'

/** The quota the browser had left, as a class; `unknown` when it does not say. */
type StorageLeft = 'under_1g' | 'under_5g' | 'under_20g' | 'more' | 'unknown'

const GIB = 1024 ** 3
// The owner waits for the estimate: a storage that broke may never answer
const ESTIMATE_TIMEOUT_MS = 2000

/** How much of the quota is left, as a class: the amounts never leave. */
async function readStorageLeft(
  storage: StorageManager | undefined
): Promise<StorageLeft> {
  try {
    const { quota, usage } = storage
      ? await withTimeout(storage.estimate(), ESTIMATE_TIMEOUT_MS, 'timeout')
      : {}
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
 * deletion). A connection the browser closes gets a `close` event (measured
 * on Chrome 156, page and shared worker); a normal `close()` fires nothing.
 * That the browser closes this database together with the keys store is
 * inferred from the incident (the connections of several databases were
 * gone at once), not measured. On that event, once: a report
 * `keys-store-closed` with the storage left as a class, then `onClosed`.
 * The report goes first: the owner reloads the page that sends it. After it
 * the watch is over: watch again for the next closure.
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
  const tell = async (): Promise<void> => {
    deps.diagnostics.report(new Error('keys store closed'), {
      // `worker` from the page too: one issue wherever the client runs
      area: 'worker',
      operation: 'keys-store-closed',
      cause: { storageLeft: await readStorageLeft(deps.storage) }
    })
    deps.onClosed()
  }
  let isOver = false
  let connection: IDBDatabase | null = null
  const request = deps.indexedDB.open('twake-chat-keys-store-watch')
  const hold = (): void => {
    connection = request.result
    // Stopped while it opened
    if (isOver) connection.close()
    connection.onclose = () => {
      if (isOver) return
      isOver = true
      void tell()
    }
  }
  // From the first open on: the connection exists while the database is
  // made, before `success`, and the browser may close it then already
  request.onupgradeneeded = hold
  request.onsuccess = hold
  return () => {
    isOver = true
    connection?.close()
  }
}
