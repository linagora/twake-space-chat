import { type MatrixCredentials } from './matrixLogin'

/** The error of a start whose saved key cannot be opened: the keys are lost. */
export const STORE_KEY_UNREADABLE = 'store_key_unreadable'

/** Where the sealed session lives: IndexedDB in the app, a map in tests. */
export interface SessionVault {
  get: (key: string) => Promise<unknown>
  set: (key: string, value: unknown) => Promise<void>
  delete: (key: string) => Promise<void>
}

interface Sealed {
  iv: Uint8Array<ArrayBuffer>
  data: ArrayBuffer
}

const KEY_ID = 'key'

function sessionId(homeserverUrl: string): string {
  return `session:${homeserverUrl}`
}

function isCredentials(value: unknown): value is MatrixCredentials {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return ['homeserverUrl', 'userId', 'deviceId', 'accessToken'].every(
    key => typeof record[key] === 'string' && record[key] !== ''
  )
}

function isSealed(value: unknown): value is Sealed {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return record.iv instanceof Uint8Array && record.data instanceof ArrayBuffer
}

function isKey(value: unknown): value is CryptoKey {
  return typeof value === 'object' && value !== null && 'algorithm' in value
}

/**
 * The key of the browser: AES-GCM, not extractable, so that the page can use
 * it and nothing can read it out of IndexedDB.
 */
async function keyOf(
  vault: SessionVault,
  create: boolean
): Promise<CryptoKey | null> {
  const existing = await vault.get(KEY_ID)
  if (isKey(existing)) return existing
  if (!create) return null
  // ponytail: two tabs creating it at once keep the last; the other's session
  // no longer opens and that tab signs in again through the SSO
  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
  await vault.set(KEY_ID, key)
  return key
}

/**
 * The Matrix session of this browser, kept when its tabs close (DECISION.md
 * D72): sealed with the key of the browser, checked with `whoami` before use,
 * removed at sign-out.
 */
export async function storePersistentSession(
  vault: SessionVault,
  credentials: MatrixCredentials
): Promise<void> {
  try {
    const key = await keyOf(vault, true)
    if (!key) return
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const data = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(JSON.stringify(credentials))
    )
    await vault.set(sessionId(credentials.homeserverUrl), { iv, data })
  } catch {
    // No storage (private window, a frame denied it): the session lives as
    // long as the page, and the next one signs in again
  }
}

export async function readPersistentSession(
  vault: SessionVault,
  homeserverUrl: string
): Promise<MatrixCredentials | null> {
  try {
    const key = await keyOf(vault, false)
    const sealed = await vault.get(sessionId(homeserverUrl))
    if (!key || !isSealed(sealed)) return null
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: sealed.iv },
      key,
      sealed.data
    )
    const value: unknown = JSON.parse(new TextDecoder().decode(plain))
    return isCredentials(value) && value.homeserverUrl === homeserverUrl
      ? value
      : null
  } catch {
    // Another key sealed it, or the storage is gone: sign in again
    return null
  }
}

export async function forgetPersistentSession(
  vault: SessionVault,
  homeserverUrl: string
): Promise<void> {
  await vault.delete(sessionId(homeserverUrl)).catch(() => undefined)
}

/** The key of the crypto store of a device, wrapped by the key of the browser. */
export interface StoreKeyDevice {
  homeserverUrl: string
  userId: string
  deviceId: string
}

const STORE_KEY_BYTES = 32

function storeKeyId(device: StoreKeyDevice): string {
  return `store-key:${device.homeserverUrl}:${device.userId}:${device.deviceId}`
}

// As Element Web does: the account and the device are authenticated data, so
// a wrapped key copied under another device does not open
function storeKeyAad(device: StoreKeyDevice): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`${device.userId}|${device.deviceId}`)
}

/**
 * The key of the crypto store of a device (DECISION.md D218): 32 random bytes
 * wrapped by the key of the browser, as Element Web keeps its pickle key.
 * Null when none is saved; throws when it is saved but cannot be opened (the
 * store must never be opened without it).
 */
export async function readStoreKey(
  vault: SessionVault,
  device: StoreKeyDevice
): Promise<Uint8Array | null> {
  const sealed = await vault.get(storeKeyId(device))
  if (sealed === undefined) return null
  const key = await keyOf(vault, false)
  if (!key || !isSealed(sealed)) throw new Error(STORE_KEY_UNREADABLE)
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: sealed.iv,
          additionalData: storeKeyAad(device)
        },
        key,
        sealed.data
      )
    )
  } catch {
    throw new Error(STORE_KEY_UNREADABLE)
  }
}

/**
 * Makes and saves the key of a new device. Null when the browser refuses the
 * storage: the store then stays as it is for the life of the page. Only the
 * owner of the keys store (D19) calls it, so that two tabs never make two.
 */
export async function createStoreKey(
  vault: SessionVault,
  device: StoreKeyDevice
): Promise<Uint8Array | null> {
  try {
    const key = await keyOf(vault, true)
    if (!key) return null
    const bytes = crypto.getRandomValues(new Uint8Array(STORE_KEY_BYTES))
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const data = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: storeKeyAad(device) },
      key,
      bytes
    )
    await vault.set(storeKeyId(device), { iv, data })
    return bytes
  } catch {
    return null
  }
}

export async function forgetStoreKey(
  vault: SessionVault,
  device: StoreKeyDevice
): Promise<void> {
  await vault.delete(storeKeyId(device)).catch(() => undefined)
}

const DB_NAME = 'twake-chat-session'
const STORE = 'session'

function settle<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result)
    }
    request.onerror = () => {
      reject(request.error ?? new Error('IndexedDB request failed'))
    }
  })
}

/** The vault of the browser, shared by its tabs and its frames. */
export function indexedDbSessionVault(): SessionVault {
  let db: Promise<IDBDatabase> | null = null
  const open = (): Promise<IDBDatabase> => {
    db ??= (() => {
      const request = indexedDB.open(DB_NAME, 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore(STORE)
      }
      return settle(request)
    })()
    return db
  }
  const run = async <T>(
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore) => IDBRequest<T>
  ): Promise<T> =>
    settle(action((await open()).transaction(STORE, mode).objectStore(STORE)))
  return {
    get: key => run('readonly', store => store.get(key)),
    set: async (key, value) => {
      await run('readwrite', store => store.put(value, key))
    },
    delete: async key => {
      await run('readwrite', store => store.delete(key))
    }
  }
}
