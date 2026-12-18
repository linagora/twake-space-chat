import { InMemoryDiagnostics } from '@/adapters/memory/InMemoryDiagnostics'

import {
  createStoreKey,
  readStoreKey,
  type SessionVault
} from './persistentSession'
import { chooseStoreKey } from './storeKey'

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
