import {
  createStoreKey,
  readStoreKey,
  type SessionVault,
  type StoreKeyDevice
} from './persistentSession'

/** The error of a start that moved the device: the caller signs in again. */
export const REKEY_MESSAGE = 'rekey'

/** Kept here, free of the SDK, so that the page can name the error. */
export const DEVICE_KEYS_DIVERGED = 'device_keys_diverged'

export function deleteDatabase(name: string): Promise<void> {
  return new Promise(resolve => {
    const request = indexedDB.deleteDatabase(name)
    request.onsuccess = () => {
      resolve()
    }
    request.onerror = () => {
      resolve()
    }
  })
}

/** Whether the Rust crypto store of the prefix given exists in IndexedDB. */
export async function cryptoStoreExists(
  prefix: string,
  factory: Pick<IDBFactory, 'databases'> = indexedDB
): Promise<boolean> {
  // ponytail: a browser without databases() (Firefox before 126) takes every
  // store for new; an old clear one then fails to open visibly, never silently
  if (typeof factory.databases !== 'function') return false
  const databases = await factory.databases()
  return databases.some(
    database => database.name === `${prefix}::matrix-sdk-crypto`
  )
}

/** The key of the search index: the key of the store, taken one way. */
export async function deriveSearchKey(
  storeKey: Uint8Array | null
): Promise<Uint8Array> {
  // No key to derive from (the browser kept none): a key of the page's life
  if (!storeKey) return crypto.getRandomValues(new Uint8Array(32))
  const material = await crypto.subtle.importKey(
    'raw',
    storeKey as Uint8Array<ArrayBuffer>,
    'HKDF',
    false,
    ['deriveBits']
  )
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(32),
      info: new TextEncoder().encode('twake-chat:search-index')
    },
    material,
    256
  )
  return new Uint8Array(bits)
}

/**
 * What the crypto store of this device opens with (D218):
 * - `key`: a saved key, or a new one for a device with no store yet; null
 *   when the browser keeps none;
 * - `clear`: an old store with no key that could not be moved to a new
 *   device yet (key backup not caught up): it stays as it is, never opened
 *   with a key, and is replaced at the next sign-in;
 * - `rekeyed`: an old store was backed up and its device signed out; the
 *   caller signs in again on a new device.
 */
export type StoreKeyChoice =
  | { kind: 'key'; key: Uint8Array | null }
  | { kind: 'clear' }
  | { kind: 'rekeyed' }

export async function chooseStoreKey(
  vault: SessionVault,
  device: StoreKeyDevice,
  old: {
    storeExists: () => Promise<boolean>
    /** Backs the old store up and signs its device out; true when done. */
    moveToNewDevice: () => Promise<boolean>
  }
): Promise<StoreKeyChoice> {
  const saved = await readStoreKey(vault, device)
  if (saved) return { kind: 'key', key: saved }
  if (!(await old.storeExists())) {
    return { kind: 'key', key: await createStoreKey(vault, device) }
  }
  return (await old.moveToNewDevice()) ? { kind: 'rekeyed' } : { kind: 'clear' }
}
