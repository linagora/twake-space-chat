import { type AccountDataClient } from 'matrix-js-sdk/lib/secret-storage'
import { ServerSideSecretStorageImpl } from 'matrix-js-sdk/lib/secret-storage'

import { RecoveryKeyHolder } from './MatrixEncryption'

// Need of 2026-11-19 (a user of chat-ng): a secret stored under several keys
// of the secret storage is read with the key the user typed, the one of the
// entry that key opens, never the first entry of the secret. Real secret
// storage of the SDK, account data in memory.
const AES = 'm.secret_storage.v1.aes-hmac-sha2'
const SECRET = 'the master key of cross-signing'
const KEY_A = new Uint8Array(32).fill(7)
const KEY_B = new Uint8Array(32).fill(9)

async function storageWithTwoKeys(
  holder: RecoveryKeyHolder
): Promise<ServerSideSecretStorageImpl> {
  const data = new Map<string, unknown>()
  // eslint-disable-next-line no-restricted-syntax -- account data is all the secret storage asks of a client
  const adapter = {
    getAccountDataFromServer: (type: string) =>
      Promise.resolve(data.get(type) ?? null),
    setAccountData: (type: string, content: unknown) => {
      data.set(type, content)
      return Promise.resolve({})
    }
  } as unknown as AccountDataClient
  // The writer knows both keys, by id
  const privateKeys: Record<string, Uint8Array> = { A: KEY_A, B: KEY_B }
  const writer = new ServerSideSecretStorageImpl(adapter, {
    getSecretStorageKey: ({ keys }) => {
      const id = Object.keys(keys)[0] ?? ''
      return Promise.resolve([id, new Uint8Array(privateKeys[id] ?? [])])
    }
  })
  await writer.addKey(AES, { key: KEY_A }, 'A')
  await writer.addKey(AES, { key: KEY_B }, 'B')
  // The first entry of the secret is the key the user does not type
  await writer.store('m.cross_signing.master', SECRET, ['A', 'B'])
  return new ServerSideSecretStorageImpl(adapter, {
    getSecretStorageKey: holder.getSecretStorageKey
  })
}

describe('RecoveryKeyHolder, a secret stored under several keys', () => {
  it('reads it with the key that opens the second entry', async () => {
    const holder = new RecoveryKeyHolder()
    const storage = await storageWithTwoKeys(holder)
    holder.hold(KEY_B, 'B')

    expect(await storage.get('m.cross_signing.master')).toBe(SECRET)
  })

  it('reads it with the key that opens the first entry', async () => {
    const holder = new RecoveryKeyHolder()
    const storage = await storageWithTwoKeys(holder)
    holder.hold(KEY_A, 'A')

    expect(await storage.get('m.cross_signing.master')).toBe(SECRET)
  })

  it('refuses a key whose id is not among those asked', async () => {
    const holder = new RecoveryKeyHolder()
    const storage = await storageWithTwoKeys(holder)
    holder.hold(KEY_A, 'unknown')

    await expect(storage.get('m.cross_signing.master')).rejects.toThrow(
      'getSecretStorageKey callback returned falsey'
    )
  })
})

// Need: an account whose default key D holds no secret, the secrets being
// encrypted under key Q alone, and the user's key opens Q. Writing without a
// key list targets the default key D: it must never encrypt under D with the
// key typed for Q, nor replace the `encrypted` map of the secret.
describe('RecoveryKeyHolder, default key D without secret, secrets under Q', () => {
  const KEY_D = new Uint8Array(32).fill(3)
  const KEY_Q = new Uint8Array(32).fill(5)
  const NAME = 'm.cross_signing.master'

  async function account(holder: RecoveryKeyHolder): Promise<{
    storage: ServerSideSecretStorageImpl
    data: Map<string, unknown>
  }> {
    const data = new Map<string, unknown>()
    // eslint-disable-next-line no-restricted-syntax -- account data is all the secret storage asks of a client
    const adapter = {
      getAccountDataFromServer: (type: string) =>
        Promise.resolve(data.get(type) ?? null),
      setAccountData: (type: string, content: unknown) => {
        data.set(type, content)
        return Promise.resolve({})
      }
    } as unknown as AccountDataClient
    const privateKeys: Record<string, Uint8Array> = { D: KEY_D, Q: KEY_Q }
    const writer = new ServerSideSecretStorageImpl(adapter, {
      getSecretStorageKey: ({ keys }) => {
        const id = Object.keys(keys)[0] ?? ''
        return Promise.resolve([id, new Uint8Array(privateKeys[id] ?? [])])
      }
    })
    await writer.addKey(AES, { key: KEY_D }, 'D')
    await writer.addKey(AES, { key: KEY_Q }, 'Q')
    await writer.setDefaultKeyId('D')
    await writer.store(NAME, SECRET, ['Q'])
    const storage = new ServerSideSecretStorageImpl(adapter, {
      getSecretStorageKey: holder.getSecretStorageKey
    })
    return { storage, data }
  }

  it('reads a secret stored under Q with the key of Q', async () => {
    const holder = new RecoveryKeyHolder()
    const { storage } = await account(holder)
    holder.hold(KEY_Q, 'Q')

    expect(await storage.get(NAME)).toBe(SECRET)
  })

  it('refuses to store without a key list, and leaves the secret as it was', async () => {
    const holder = new RecoveryKeyHolder()
    const { storage, data } = await account(holder)
    holder.hold(KEY_Q, 'Q')
    const before = structuredClone(data.get(NAME))

    await expect(storage.store(NAME, 'another secret')).rejects.toThrow()

    expect(data.get(NAME)).toEqual(before)
    expect(
      Object.keys((data.get(NAME) as { encrypted: object }).encrypted)
    ).toEqual(['Q'])
  })

  it('answers no key when the id held is not among those asked', async () => {
    const holder = new RecoveryKeyHolder()
    holder.hold(KEY_Q, 'Q')

    expect(await holder.getSecretStorageKey({ keys: { D: {} } })).toBeNull()
  })

  it('keeps the first entry when the key is held with no id', async () => {
    const holder = new RecoveryKeyHolder()
    holder.hold(KEY_Q)

    const answer = await holder.getSecretStorageKey({ keys: { Q: {}, D: {} } })

    expect(answer?.[0]).toBe('Q')
    expect(answer?.[1]).toEqual(KEY_Q)
  })
})
