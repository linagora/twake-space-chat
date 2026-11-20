import { type MatrixClient } from 'matrix-js-sdk'
import { CryptoEvent } from 'matrix-js-sdk/lib/crypto-api'

import { type Diagnostics } from '@/application/ports/Diagnostics'

// A device that sends the backup key does so a little after the verification
// is done; one that never does is not waited for longer than this (Dxxx).
const KEY_WAIT_MS = 10 * 60 * 1000

/**
 * Restores the history from the key backup once its key is in the store:
 * at once when it is, else when the SDK says it cached it (issue 1333: the
 * SDK throws « No decryption key found » without it). One wait at a time;
 * `cancel` ends it.
 */
export function historyRestorer(
  client: MatrixClient,
  diagnostics: Diagnostics | undefined
): { restore: () => Promise<void>; cancel: () => void } {
  let cancel = (): void => undefined
  const wait = { on: false }

  // A function, not the flag: cancel may flip it during the await
  const isWaiting = (): boolean => wait.on

  const run = (): void => {
    client
      .getCrypto()
      ?.restoreKeyBackup()
      .catch((error: unknown) => {
        diagnostics?.report(error, {
          area: 'sdk',
          operation: 'restore-key-backup'
        })
      })
  }

  const restore = async (): Promise<void> => {
    if (wait.on) return
    wait.on = true
    const stop = (): void => {
      client.off(CryptoEvent.KeyBackupDecryptionKeyCached, onKey)
      clearTimeout(timer)
      wait.on = false
      cancel = (): void => undefined
    }
    const onKey = (): void => {
      stop()
      run()
    }
    const timer = setTimeout(stop, KEY_WAIT_MS)
    cancel = stop
    // Listening first: a key cached while we ask is not missed
    client.on(CryptoEvent.KeyBackupDecryptionKeyCached, onKey)
    // A store that cannot be read is no key yet: the wait goes on
    const key = await client
      .getCrypto()
      ?.getSessionBackupPrivateKey()
      .catch((error: unknown) => {
        diagnostics?.report(error, {
          area: 'sdk',
          operation: 'read-backup-key'
        })
        return null
      })
    if (key && isWaiting()) onKey()
  }

  return {
    restore,
    cancel: () => {
      cancel()
    }
  }
}
