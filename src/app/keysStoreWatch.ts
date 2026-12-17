import { type Diagnostics } from '@/application/ports/Diagnostics'
import { ignoreExpected } from '@/domain/expected'

import { withTimeout } from './deadWorker'

type StorageLeft = 'under_1g' | 'under_5g' | 'under_20g' | 'more' | 'unknown'

const GIB = 1024 ** 3
const ESTIMATE_TIMEOUT_MS = 2000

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
  } catch (error) {
    ignoreExpected(error, 'a browser that cannot estimate says nothing')
    return 'unknown'
  }
}

export function watchKeysStore(deps: {
  indexedDB: IDBFactory
  storage: StorageManager | undefined
  diagnostics: Diagnostics
  onClosed: () => void
}): () => void {
  const tell = async (): Promise<void> => {
    deps.diagnostics.report(new Error('keys store closed'), {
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
    if (isOver) connection.close()
    connection.onclose = () => {
      if (isOver) return
      isOver = true
      void tell()
    }
  }
  request.onupgradeneeded = hold
  request.onsuccess = hold
  return () => {
    isOver = true
    connection?.close()
  }
}
