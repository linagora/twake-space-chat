import { type MatrixClient } from 'matrix-js-sdk'
import { encodeRecoveryKey } from 'matrix-js-sdk/lib/crypto-api'

import { MatrixEncryption, RecoveryKeyHolder } from './MatrixEncryption'

// Need of 2026-11-19 (a user of chat-ng): the recovery key, the same on the
// mobile app and the old chat, was refused with « invalid_key ». The account
// has several keys of secret storage; the master key of cross-signing is
// encrypted by one that is not the default one. A recovery key is right when
// it opens a key that encrypts the master key.
const keyBytes = (seed: number): Uint8Array => new Uint8Array(32).fill(seed)
const recoveryKeyOf = (seed: number): string =>
  encodeRecoveryKey(keyBytes(seed)) ?? ''

interface StorageKeyInfo {
  opensWith: number
}

function setup(
  masterKeys: Record<string, StorageKeyInfo>,
  defaultKey: [string, StorageKeyInfo]
): MatrixEncryption {
  const crypto = {
    checkKeyBackupAndEnable: () => Promise.resolve(null),
    userHasCrossSigningKeys: () => Promise.resolve(true),
    loadSessionBackupPrivateKeyFromSecretStorage: () => Promise.resolve(),
    bootstrapCrossSigning: () => Promise.resolve(),
    crossSignDevice: () => Promise.resolve(),
    getUserDeviceInfo: () => Promise.resolve(new Map()),
    restoreKeyBackup: () => Promise.resolve({})
  }
  // eslint-disable-next-line no-restricted-syntax -- a client of the few calls the verification makes
  const client = {
    getCrypto: () => crypto,
    getDeviceId: () => 'DEVICE',
    getUserId: () => '@a:localhost',
    secretStorage: {
      getDefaultKeyId: () => Promise.resolve(defaultKey[0]),
      getKey: () => Promise.resolve(defaultKey),
      isStored: () => Promise.resolve(masterKeys),
      checkKey: (key: Uint8Array, info: StorageKeyInfo) =>
        Promise.resolve(key[0] === info.opensWith)
    }
  } as unknown as MatrixClient
  return new MatrixEncryption(client, new RecoveryKeyHolder())
}

describe('MatrixEncryption, the recovery key of an account with several secret storage keys', () => {
  const DEFAULT: [string, StorageKeyInfo] = ['default', { opensWith: 1 }]
  const OTHER: StorageKeyInfo = { opensWith: 2 }

  it('accepts the key of the default secret storage key', async () => {
    const encryption = setup({ default: DEFAULT[1] }, DEFAULT)

    expect(await encryption.saveDeviceVerification(recoveryKeyOf(1))).toEqual({
      ok: true
    })
  })

  it('accepts the key of another secret storage key that encrypts the master key', async () => {
    const encryption = setup({ other: OTHER }, DEFAULT)

    expect(await encryption.saveDeviceVerification(recoveryKeyOf(2))).toEqual({
      ok: true
    })
  })

  it('refuses a key that opens none of the keys that encrypt the master key', async () => {
    const encryption = setup({ other: OTHER }, DEFAULT)

    expect(await encryption.saveDeviceVerification(recoveryKeyOf(3))).toEqual({
      ok: false,
      error: 'invalid_key'
    })
  })

  // A setup cut short: a default key, no secret stored yet
  it('refuses a key that is not the default one when no key encrypts the master key', async () => {
    const encryption = setup({}, DEFAULT)

    expect(await encryption.saveDeviceVerification(recoveryKeyOf(3))).toEqual({
      ok: false,
      error: 'invalid_key'
    })
  })

  it('does not refuse the default key when no key encrypts the master key', async () => {
    const encryption = setup({}, DEFAULT)

    expect(
      await encryption.saveDeviceVerification(recoveryKeyOf(1))
    ).not.toEqual({ ok: false, error: 'invalid_key' })
  })
})
