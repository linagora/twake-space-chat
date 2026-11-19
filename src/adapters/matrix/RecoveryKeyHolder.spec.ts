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

  it('falls back on the first entry when the id held is not among those asked', async () => {
    const holder = new RecoveryKeyHolder()
    const storage = await storageWithTwoKeys(holder)
    holder.hold(KEY_A, 'unknown')

    expect(await storage.get('m.cross_signing.master')).toBe(SECRET)
  })
})
