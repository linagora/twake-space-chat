import { type Diagnostics } from '@/application/ports/Diagnostics'

export const REKEY_MESSAGE = 'rekey'

export const DEVICE_KEYS_DIVERGED = 'device_keys_diverged'

export const KEYS_STORE_TAKEN = 'keys_store_taken'

export function isKeysStoreTaken(error: unknown): boolean {
  return error instanceof Error && error.message === KEYS_STORE_TAKEN
}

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

export async function cryptoStoreExists(
  prefix: string,
  factory: Pick<IDBFactory, 'databases'> = indexedDB
): Promise<boolean> {
  if (typeof factory.databases !== 'function') return false
  const databases = await factory.databases()
  return databases.some(
    database => database.name === `${prefix}::matrix-sdk-crypto`
  )
}

export async function deriveSearchKey(
  storeKey: Uint8Array | null
): Promise<Uint8Array> {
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

export type StoreKeyChoice =
  | { kind: 'key'; key: Uint8Array | null }
  | { kind: 'clear' }
  | { kind: 'rekeyed' }

export interface StoreKeySource {
  read(): Promise<Uint8Array | null>
  create(): Promise<Uint8Array | null>
}

export async function chooseStoreKey(
  source: StoreKeySource,
  old: {
    storeExists: () => Promise<boolean>
    moveToNewDevice: () => Promise<boolean>
  },
  diagnostics?: Diagnostics
): Promise<StoreKeyChoice> {
  const saved = await source.read()
  if (saved) return { kind: 'key', key: saved }
  if (!(await old.storeExists())) {
    const key = await source.create()
    if (!key) {
      diagnostics?.report(new Error('store key not saved'), {
        area: 'sdk',
        operation: 'create-store-key'
      })
    }
    return { kind: 'key', key }
  }
  return (await old.moveToNewDevice()) ? { kind: 'rekeyed' } : { kind: 'clear' }
}
