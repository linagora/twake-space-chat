import { createClient } from 'matrix-js-sdk'
import { CryptoEvent } from 'matrix-js-sdk/lib/crypto-api'

import { type Diagnostics } from '@/application/ports/Diagnostics'
import { expected } from '@/domain/expected'

import { type MatrixCredentials } from './matrixLogin'
import { forgetStoreKey, type SessionVault } from './persistentSession'
import { quietLogger } from './quietLogger'
import { cryptoDatabasePrefix } from './startMatrixChat'
import { deleteDatabase } from './storeKey'

const BACKUP_WAIT_MS = 20_000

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
  await Promise.resolve()
    .then(() =>
      client.clearStores({
        cryptoDatabasePrefix: cryptoDatabasePrefix(credentials)
      })
    )
    .catch(expected('signed out already, the caller sweeps what stays'))
  return true
}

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
    .catch(
      expected(
        'the token may be dead already, the device is dropped locally anyway'
      )
    )
  await forgetStoreKey(vault, credentials)
  for (const name of [
    `${prefix}::matrix-sdk-crypto`,
    `${prefix}::matrix-sdk-crypto-meta`,
    `twake-chat-search:${prefix}`
  ]) {
    await deleteDatabase(name)
  }
}
