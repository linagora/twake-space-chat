import {
  createStoreKey,
  readStoreKey,
  type SessionVault
} from './persistentSession'
import {
  chooseStoreKey,
  type StoreKeySource,
  cryptoStoreExists,
  deriveSearchKey
} from './storeKey'

const makeVault = (): SessionVault => {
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
const DEVICE = { homeserverUrl: 'https://h', userId: '@a:h', deviceId: 'D' }
const sourceOf = (vault: SessionVault): StoreKeySource => ({
  read: () => readStoreKey(vault, DEVICE),
  create: () => createStoreKey(vault, DEVICE)
})

describe('chooseStoreKey', () => {
  it('makes a key for a device with no store, then gives the same one', async () => {
    const vault = makeVault()
    const old = {
      storeExists: () => Promise.resolve(false),
      moveToNewDevice: jest.fn()
    }

    const first = await chooseStoreKey(sourceOf(vault), old)
    const second = await chooseStoreKey(sourceOf(vault), old)

    expect(first).toMatchObject({ kind: 'key' })
    expect(second).toEqual(first)
    expect(old.moveToNewDevice).not.toHaveBeenCalled()
  })

  it('never puts a key on an old clear store: it moves to a new device', async () => {
    const vault = makeVault()
    const moveToNewDevice = jest.fn().mockResolvedValue(true)

    const choice = await chooseStoreKey(sourceOf(vault), {
      storeExists: () => Promise.resolve(true),
      moveToNewDevice
    })

    expect(choice).toEqual({ kind: 'rekeyed' })
    expect(moveToNewDevice).toHaveBeenCalledTimes(1)
    // No key was made for the old device
    expect(
      await chooseStoreKey(sourceOf(vault), {
        storeExists: () => Promise.resolve(false),
        moveToNewDevice
      })
    ).toMatchObject({ kind: 'key' })
  })

  it('keeps the old clear store, with no key, when the backup lags', async () => {
    const vault = makeVault()

    const choice = await chooseStoreKey(sourceOf(vault), {
      storeExists: () => Promise.resolve(true),
      moveToNewDevice: () => Promise.resolve(false)
    })

    expect(choice).toEqual({ kind: 'clear' })
  })

  it('opens with the saved key even when a store exists', async () => {
    const vault = makeVault()
    const key = await createStoreKey(vault, DEVICE)

    const choice = await chooseStoreKey(sourceOf(vault), {
      storeExists: () => Promise.resolve(true),
      moveToNewDevice: jest.fn()
    })

    expect(choice).toEqual({ kind: 'key', key })
  })
})

describe('cryptoStoreExists', () => {
  it('looks for the crypto database of the prefix, nothing else', async () => {
    const factory = {
      databases: () =>
        Promise.resolve([
          { name: 'p::matrix-sdk-crypto' },
          { name: 'q::matrix-sdk-crypto-meta' }
        ])
    }

    expect(await cryptoStoreExists('p', factory)).toBe(true)
    expect(await cryptoStoreExists('q', factory)).toBe(false)
    expect(await cryptoStoreExists('p', {} as IDBFactory)).toBe(false)
  })
})

describe('deriveSearchKey', () => {
  it('is deterministic and differs from the key of the store', async () => {
    const key = new Uint8Array(32).fill(5)

    const a = await deriveSearchKey(key)
    const b = await deriveSearchKey(key)

    expect(a).toEqual(b)
    expect(a).toHaveLength(32)
    expect(a).not.toEqual(key)
    expect(await deriveSearchKey(null)).not.toEqual(a)
  })
})
