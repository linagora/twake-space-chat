import { createClient } from 'matrix-js-sdk'
import { CryptoEvent } from 'matrix-js-sdk/lib/crypto-api'

import { type Diagnostics } from '@/application/ports/Diagnostics'

import { type MatrixCredentials } from './matrixLogin'
import { forgetStoreKey, type SessionVault } from './persistentSession'
import { quietLogger } from './quietLogger'
import { cryptoDatabasePrefix } from './startMatrixChat'
import { deleteDatabase } from './storeKey'

const BACKUP_WAIT_MS = 20_000

/**
 * Moves an old clear crypto store to a new device (D218). A key cannot be put
 * on a store that has none, and wiping it under the same device id would make
 * new identity keys that every other device refuses. So: the key backup is
 * brought up to date, then the device is signed out on the server and its
 * store deleted; the caller signs in again, which makes a new device.
 *
 * False, with nothing touched, when the backup is missing or lags: the old
 * store stays in use and goes at the next sign-out.
 */
export async function rekeyDevice(
  credentials: MatrixCredentials,
  waitMs: number = BACKUP_WAIT_MS,
  diagnostics?: Diagnostics
): Promise<boolean> {
  const client = createClient({
    baseUrl: credentials.homeserverUrl,
    userId: credentials.userId,
    deviceId: credentials.deviceId,
    accessToken: credentials.accessToken,
    // No Matrix id in the logs of a production build (D214)
    ...(process.env.NODE_ENV === 'production' && { logger: quietLogger })
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await client.initRustCrypto({
      useIndexedDB: true,
      cryptoDatabasePrefix: cryptoDatabasePrefix(credentials)
    })
    const crypto = client.getCrypto()
    if (!crypto) return false
    // Listening before the check: the loop may end at once
    const caughtUp = new Promise<boolean>(resolve => {
      timer = setTimeout(() => {
        resolve(false)
      }, waitMs)
      client.on(CryptoEvent.KeyBackupSessionsRemaining, remaining => {
        if (remaining === 0) resolve(true)
      })
    })
    await crypto.checkKeyBackupAndEnable()
    if ((await crypto.getActiveSessionBackupVersion()) === null) return false
    if (!(await caughtUp)) return false
    await client.logout(true)
  } catch (error) {
    diagnostics?.report(error, { area: 'sdk', operation: 'rekey-device' })
    return false
  } finally {
    clearTimeout(timer)
    client.stopClient()
  }
  // Signed out: the rest is housekeeping, the caller sweeps what stays
  await Promise.resolve()
    .then(() =>
      client.clearStores({
        cryptoDatabasePrefix: cryptoDatabasePrefix(credentials)
      })
    )
    // eslint-disable-next-line no-restricted-syntax -- expected: signed out already, the caller sweeps what stays
    .catch(() => undefined)
  return true
}

/**
 * A device whose saved key cannot be opened: its keys are lost for good. It
 * is signed out on the server when it still can be, and its stores deleted;
 * the caller signs in again on a new device.
 */
export async function abandonDevice(
  vault: SessionVault,
  credentials: MatrixCredentials
): Promise<void> {
  const prefix = cryptoDatabasePrefix(credentials)
  await createClient({
    baseUrl: credentials.homeserverUrl,
    accessToken: credentials.accessToken,
    ...(process.env.NODE_ENV === 'production' && { logger: quietLogger })
  })
    .logout(true)
    // eslint-disable-next-line no-restricted-syntax -- expected: the token may be dead already, the device is dropped locally anyway
    .catch(() => undefined)
  await forgetStoreKey(vault, credentials)
  for (const name of [
    `${prefix}::matrix-sdk-crypto`,
    `${prefix}::matrix-sdk-crypto-meta`,
    `twake-chat-search:${prefix}`
  ]) {
    await deleteDatabase(name)
  }
}
