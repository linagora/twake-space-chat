import { type MatrixCredentials } from './matrixLogin'

export const STORE_KEY_UNREADABLE = 'store_key_unreadable'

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
const ACCOUNTS_ID = 'accounts'

function sessionId(userId: string): string {
  return `session:${userId}`
}

function legacySessionId(homeserverUrl: string): string {
  return `session:${homeserverUrl}`
}

interface AccountList {
  userIds: string[]
  active: string | null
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

function isAccountList(value: unknown): value is AccountList {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    Array.isArray(record.userIds) &&
    record.userIds.every(userId => typeof userId === 'string') &&
    (record.active === null || typeof record.active === 'string')
  )
}

async function keyOf(
  vault: SessionVault,
  create: boolean
): Promise<CryptoKey | null> {
  const existing = await vault.get(KEY_ID)
  if (isKey(existing)) return existing
  if (!create) return null
  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
  await vault.set(KEY_ID, key)
  return key
}

async function readList(vault: SessionVault): Promise<AccountList> {
  const list = await vault.get(ACCOUNTS_ID)
  return isAccountList(list) ? list : { userIds: [], active: null }
}

async function changeList(
  vault: SessionVault,
  change: (list: AccountList) => AccountList
): Promise<void> {
  const next = change(await readList(vault))
  await vault.set(ACCOUNTS_ID, {
    userIds: next.userIds,
    active:
      next.active !== null && next.userIds.includes(next.active)
        ? next.active
        : (next.userIds[0] ?? null)
  })
}

async function unseal(
  vault: SessionVault,
  key: CryptoKey,
  id: string
): Promise<MatrixCredentials | null> {
  try {
    const sealed = await vault.get(id)
    if (!isSealed(sealed)) return null
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: sealed.iv },
      key,
      sealed.data
    )
    const value: unknown = JSON.parse(new TextDecoder().decode(plain))
    return isCredentials(value) ? value : null
  } catch {
    return null
  }
}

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
    await vault.set(sessionId(credentials.userId), { iv, data })
    await changeList(vault, list => ({
      ...list,
      userIds: list.userIds.includes(credentials.userId)
        ? list.userIds
        : [...list.userIds, credentials.userId]
    }))
  } catch {
    // No storage (private window, a frame denied it): the session lives as
    // long as the page, and the next one signs in again
  }
}

export interface PersistentSessions {
  accounts: MatrixCredentials[]
  active: string | null
}

export async function readPersistentSessions(
  vault: SessionVault,
  legacyHomeserverUrl?: string
): Promise<PersistentSessions> {
  try {
    const key = await keyOf(vault, false)
    if (!key) return { accounts: [], active: null }
    if (legacyHomeserverUrl !== undefined) {
      const legacy = await unseal(
        vault,
        key,
        legacySessionId(legacyHomeserverUrl)
      )
      if (legacy?.homeserverUrl === legacyHomeserverUrl) {
        await storePersistentSession(vault, legacy)
      }
      await vault.delete(legacySessionId(legacyHomeserverUrl))
    }
    const list = await readList(vault)
    const accounts: MatrixCredentials[] = []
    for (const userId of list.userIds) {
      const credentials = await unseal(vault, key, sessionId(userId))
      if (credentials?.userId === userId) accounts.push(credentials)
    }
    const active = accounts.some(account => account.userId === list.active)
      ? list.active
      : (accounts[0]?.userId ?? null)
    return { accounts, active }
  } catch {
    return { accounts: [], active: null }
  }
}

export async function saveActiveSession(
  vault: SessionVault,
  userId: string
): Promise<void> {
  await changeList(vault, list => ({ ...list, active: userId })).catch(
    () => undefined
  )
}

export async function forgetPersistentSession(
  vault: SessionVault,
  userId: string
): Promise<void> {
  await vault.delete(sessionId(userId)).catch(() => undefined)
  await changeList(vault, list => ({
    ...list,
    userIds: list.userIds.filter(other => other !== userId)
  })).catch(() => undefined)
}

export interface StoreKeyDevice {
  homeserverUrl: string
  userId: string
  deviceId: string
}

const STORE_KEY_BYTES = 32

function storeKeyId(device: StoreKeyDevice): string {
  return `store-key:${device.homeserverUrl}:${device.userId}:${device.deviceId}`
}

function storeKeyAad(device: StoreKeyDevice): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`${device.userId}|${device.deviceId}`)
}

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

// The people who share a browser keep one list of accounts each
export function scopedSessionVault(
  vault: SessionVault,
  scope: string
): SessionVault {
  const keyOfScope = (key: string): string =>
    key === ACCOUNTS_ID ? `${ACCOUNTS_ID}:${scope}` : key
  return {
    get: key => vault.get(keyOfScope(key)),
    set: (key, value) => vault.set(keyOfScope(key), value),
    delete: key => vault.delete(keyOfScope(key))
  }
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
