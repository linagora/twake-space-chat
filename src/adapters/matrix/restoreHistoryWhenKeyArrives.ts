import { type MatrixClient } from 'matrix-js-sdk'
import { CryptoEvent } from 'matrix-js-sdk/lib/crypto-api'

import { type Diagnostics } from '@/application/ports/Diagnostics'

const KEY_WAIT_MS = 10 * 60 * 1000

export function historyRestorer(
  client: MatrixClient,
  diagnostics: Diagnostics | undefined
): { restore: () => Promise<void>; cancel: () => void } {
  let cancel = (): void => undefined
  const wait = { on: false }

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
    client.on(CryptoEvent.KeyBackupDecryptionKeyCached, onKey)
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
