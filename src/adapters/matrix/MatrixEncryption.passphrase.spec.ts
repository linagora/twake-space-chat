import { type MatrixClient } from 'matrix-js-sdk'
import {
  deriveRecoveryKeyFromPassphrase,
  encodeRecoveryKey
} from 'matrix-js-sdk/lib/crypto-api'

import { MatrixEncryption, RecoveryKeyHolder } from './MatrixEncryption'

// Need of 2026-12-04 (a tester of chat-ng): « I cannot use recovery key to
// verify device ». Users coming from Element often keep a Security Phrase, not
// a recovery key. Matrix spec: the description of the secret storage key
// (`m.secret_storage.key.<id>`) may carry `passphrase: { algorithm:
// "m.pbkdf2", salt, iterations, bits }`; the key is PBKDF2-SHA512 of the
// phrase. Text that is no recovery key is tried as that phrase.
const PHRASE = 'correct horse battery staple'
const SALT = 'a-salt-of-the-account'
const ITERATIONS = 10

interface StorageKeyInfo {
  passphrase?: {
    algorithm: string
    salt: string
    iterations: number
    bits?: number
  }
  /** The key bytes this storage key opens with. */
  opensWith: Uint8Array
}

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((byte, index) => byte === b[index])

function setup(info: StorageKeyInfo): MatrixEncryption {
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
      getDefaultKeyId: () => Promise.resolve('default'),
      getKey: () => Promise.resolve(['default', info]),
      isStored: () => Promise.resolve({ default: info }),
      checkKey: (key: Uint8Array, opened: StorageKeyInfo) =>
        Promise.resolve(sameBytes(key, opened.opensWith))
    }
  } as unknown as MatrixClient
  return new MatrixEncryption(client, new RecoveryKeyHolder())
}

async function withPassphrase(
  passphrase = PHRASE
): Promise<{ encryption: MatrixEncryption }> {
  const opensWith = await deriveRecoveryKeyFromPassphrase(
    passphrase,
    SALT,
    ITERATIONS,
    256
  )
  return {
    encryption: setup({
      opensWith,
      passphrase: {
        algorithm: 'm.pbkdf2',
        salt: SALT,
        iterations: ITERATIONS,
        bits: 256
      }
    })
  }
}

describe('MatrixEncryption, the security phrase of the secret storage key', () => {
  it('verifies the device with the phrase of the account', async () => {
    const { encryption } = await withPassphrase()

    expect(await encryption.saveDeviceVerification(PHRASE)).toEqual({
      ok: true
    })
  })

  it('refuses a wrong phrase as an invalid key', async () => {
    const { encryption } = await withPassphrase()

    expect(
      await encryption.saveDeviceVerification('correct horse battery stapler')
    ).toEqual({ ok: false, error: 'invalid_key' })
  })

  it('still verifies with the recovery key when the account also has a phrase', async () => {
    const bytes = new Uint8Array(32).fill(5)
    const encryption = setup({
      opensWith: bytes,
      passphrase: {
        algorithm: 'm.pbkdf2',
        salt: SALT,
        iterations: ITERATIONS,
        bits: 256
      }
    })

    expect(
      await encryption.saveDeviceVerification(encodeRecoveryKey(bytes) ?? '')
    ).toEqual({ ok: true })
  })

  it('refuses text that is no recovery key when the secret storage key has no phrase', async () => {
    const encryption = setup({ opensWith: new Uint8Array(32).fill(5) })

    expect(await encryption.saveDeviceVerification(PHRASE)).toEqual({
      ok: false,
      error: 'invalid_key'
    })
  })

  it('refuses a phrase when the passphrase is of an algorithm it does not know', async () => {
    const opensWith = await deriveRecoveryKeyFromPassphrase(
      PHRASE,
      SALT,
      ITERATIONS,
      256
    )
    const encryption = setup({
      opensWith,
      passphrase: {
        algorithm: 'm.argon2',
        salt: SALT,
        iterations: ITERATIONS,
        bits: 256
      }
    })

    expect(await encryption.saveDeviceVerification(PHRASE)).toEqual({
      ok: false,
      error: 'invalid_key'
    })
  })
})
