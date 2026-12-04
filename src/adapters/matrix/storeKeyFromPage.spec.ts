import { InMemoryDiagnostics } from '@/adapters/memory/InMemoryDiagnostics'

import {
  createStoreKey,
  readStoreKey,
  type SessionVault
} from './persistentSession'
import { chooseStoreKey } from './storeKey'

// Safari (iOS and macOS), 2026-12-05: in a SharedWorker, IndexedDB cannot
// store a CryptoKey (put: DataCloneError) and reads back as null the one the
// page stored. The browser key of the vault is a CryptoKey, so a worker that
// opened the vault itself could never keep the key of its keys store: every
// restart found a store without key, moved to a new device and signed the
// user out (D218).
//
// So the worker no longer opens the vault: the page that starts the account
// reads or makes the key bytes and the worker receives them. The page's end
// is `source`, here over the real functions and a working vault; the worker
// is never given a vault.
//
// Assumed shape of the fix (the spec fixes the behaviour, not the names):
// chooseStoreKey(source, old, diagnostics?) with
// source = { read(): Promise<Uint8Array | null>, create(): Promise<Uint8Array | null> }
//
// matrixSession.ts cannot be loaded by Jest (import.meta), which is why the
// choice is specified here and not through startMatrixServices.

const DEVICE = { homeserverUrl: 'https://h', userId: '@a:h', deviceId: 'D' }

function pageSource(vault: SessionVault): {
  read: () => Promise<Uint8Array | null>
  create: () => Promise<Uint8Array | null>
} {
  return {
    read: () => readStoreKey(vault, DEVICE),
    create: () => createStoreKey(vault, DEVICE)
  }
}

function makeVault(): SessionVault {
  const items = new Map<string, unknown>()
  return {
    get: key => Promise.resolve(items.get(key)),
    set: (key, value) => {
      items.set(key, value)
      return Promise.resolve()
    },
    delete: key => {
      items.delete(key)
      return Promise.resolve()
    }
  }
}

const noOldStore = (): {
  storeExists: () => Promise<boolean>
  moveToNewDevice: jest.Mock
} => ({
  storeExists: () => Promise.resolve(false),
  moveToNewDevice: jest.fn()
})

it('keeps the key made by the page: a restart gets it, and the device stays', async () => {
  const source = pageSource(makeVault())
  const old = {
    storeExists: jest.fn().mockResolvedValueOnce(false).mockResolvedValue(true),
    moveToNewDevice: jest.fn()
  }

  const first = await chooseStoreKey(source, old)
  // The restart: the crypto store now exists
  const second = await chooseStoreKey(source, old)

  expect(first).toMatchObject({
    kind: 'key',
    key: expect.any(Uint8Array) as unknown
  })
  expect(second).toEqual(first)
  expect(old.moveToNewDevice).not.toHaveBeenCalled()
})

it('says so when the key cannot be saved, instead of a clear store in silence', async () => {
  const diagnostics = new InMemoryDiagnostics()
  const source = {
    read: () => Promise.resolve(null),
    create: () => Promise.resolve(null)
  }

  await chooseStoreKey(source, noOldStore(), diagnostics)

  expect(diagnostics.reports).toHaveLength(1)
})
