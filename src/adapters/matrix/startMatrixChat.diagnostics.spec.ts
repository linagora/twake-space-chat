import { MatrixClient, MatrixHttpApi } from 'matrix-js-sdk'
import { CryptoEvent } from 'matrix-js-sdk/lib/crypto-api'

import { InMemoryDiagnostics } from '@/adapters/memory/InMemoryDiagnostics'

import { MatrixVerification } from './MatrixVerification'
import { type MatrixCredentials } from './matrixLogin'
import { startMatrixChat, type MatrixChat } from './startMatrixChat'

jest.mock('./MatrixChatRepository', () => ({
  MatrixChatRepository: class {
    saveOpenRoom = (): void => undefined
    watchResponses = (): void => undefined
  }
}))
jest.mock('./MatrixEncryption', () => ({
  MatrixEncryption: jest.fn(),
  RecoveryKeyHolder: class {
    getSecretStorageKey = (): void => undefined
  }
}))
jest.mock('./MatrixVerification', () => ({ MatrixVerification: jest.fn() }))
jest.mock('./botCommands', () => ({ nameRoomsAfterPeople: jest.fn() }))
jest.mock('./remoteJoin', () => ({ catchUpRemoteJoin: jest.fn() }))

const CREDENTIALS: MatrixCredentials = {
  homeserverUrl: 'https://matrix.example.org',
  userId: '@alice:example.org',
  deviceId: 'DEVICE',
  accessToken: 'secret-token'
}

const noPersonalData = (diagnostics: InMemoryDiagnostics): void => {
  expect(JSON.stringify(diagnostics.reports[0]?.context)).not.toMatch(
    /alice|secret|DEVICE|example\.org/
  )
  expect(diagnostics.reports[0]?.context.area).toBe('sdk')
}

// The real client, with its network and crypto replaced on the prototype
function fakeClient(crypto: Record<string, unknown>, query: jest.Mock): void {
  const proto = MatrixClient.prototype
  jest.spyOn(proto, 'initRustCrypto').mockResolvedValue(undefined)
  jest.spyOn(proto, 'startClient').mockResolvedValue(undefined)
  jest.spyOn(proto, 'stopClient').mockImplementation(() => undefined)
  jest.spyOn(proto, 'getCrypto').mockReturnValue(crypto as never)
  jest.spyOn(proto, 'getUserId').mockReturnValue(CREDENTIALS.userId)
  jest.spyOn(proto, 'getDeviceId').mockReturnValue(CREDENTIALS.deviceId)
  jest
    .spyOn(MatrixHttpApi.prototype, 'authedRequest')
    .mockImplementation(query as never)
}

// Issue 738: three failures of the start vanished. Each goes to the
// diagnostics once, and what the user gets stays as it was.
describe('startMatrixChat failures that must leave a trace', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('reports a failed check of the published keys and still starts, as not diverged', async () => {
    const failure = new Error('keys/query 500')
    const crypto = {
      getOwnDeviceKeys: jest.fn().mockResolvedValue({ ed25519: 'K' })
    }
    fakeClient(crypto, jest.fn().mockRejectedValue(failure))
    const diagnostics = new InMemoryDiagnostics()

    const chat = await startMatrixChat(CREDENTIALS, {
      useIndexedDB: false,
      diagnostics
    })

    expect(chat.client).toBeDefined()
    expect(diagnostics.reports).toHaveLength(1)
    expect(diagnostics.reports[0]?.error).toBe(failure)
    noPersonalData(diagnostics)
  })

  describe('after another device verified this one', () => {
    const KEY_CACHED = CryptoEvent.KeyBackupDecryptionKeyCached
    // What the SDK throws when the store has no backup key (rust-crypto.ts,
    // restoreKeyBackup): Sentry TWAKE-CHAT-29, issue 1333
    const NO_KEY = 'No decryption key found in crypto store'

    interface Device {
      onVerified: () => Promise<void>
      chat: MatrixChat
      diagnostics: InMemoryDiagnostics
      restoreKeyBackup: jest.Mock
      /** The other device sent the backup key: the SDK caches it and says so. */
      receiveBackupKey: () => void
      /** What listens to the SDK and what waits, before the verification. */
      idle: { listeners: number; timers: number }
      pending: () => { listeners: number; timers: number }
    }

    /**
     * A device as the SDK shows it around the backup key: no key in its store
     * until another device sends it, and a restore that fails without one.
     */
    async function verifiedDevice(
      options: {
        hasBackupKey?: boolean
        checkKeyBackupAndEnable?: jest.Mock
        /** The restore itself, once the key is there. */
        restore?: () => Promise<unknown>
      } = {}
    ): Promise<Device> {
      let hasKey = options.hasBackupKey ?? false
      const restoreKeyBackup = jest.fn(() =>
        hasKey
          ? (options.restore?.() ?? Promise.resolve({}))
          : Promise.reject(new Error(NO_KEY))
      )
      fakeClient(
        {
          getOwnDeviceKeys: jest.fn().mockResolvedValue(null),
          checkKeyBackupAndEnable:
            options.checkKeyBackupAndEnable ??
            jest.fn().mockResolvedValue(null),
          getSessionBackupPrivateKey: jest.fn(() =>
            Promise.resolve(hasKey ? new Uint8Array(32) : null)
          ),
          restoreKeyBackup
        },
        jest.fn()
      )
      const diagnostics = new InMemoryDiagnostics()
      const chat = await startMatrixChat(CREDENTIALS, {
        useIndexedDB: false,
        diagnostics
      })
      const pending = (): { listeners: number; timers: number } => ({
        listeners: chat.client.listenerCount(KEY_CACHED),
        timers: jest.getTimerCount()
      })
      return {
        onVerified: jest
          .mocked(MatrixVerification)
          .mock.calls.at(-1)?.[1] as never,
        chat,
        diagnostics,
        restoreKeyBackup,
        receiveBackupKey: () => {
          hasKey = true
          chat.client.emit(KEY_CACHED, '1')
        },
        idle: pending(),
        pending
      }
    }

    const SECOND = 1000
    const MINUTE = 60 * SECOND

    beforeEach(() => {
      jest.useFakeTimers()
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it('reports a failed key backup check once, and the callback still resolves', async () => {
      const failure = new Error('backup check failed')
      const device = await verifiedDevice({
        hasBackupKey: true,
        checkKeyBackupAndEnable: jest.fn().mockRejectedValue(failure)
      })

      await expect(device.onVerified()).resolves.toBeUndefined()
      await jest.advanceTimersByTimeAsync(SECOND)

      expect(device.diagnostics.reports).toHaveLength(1)
      expect(device.diagnostics.reports[0]?.error).toBe(failure)
      noPersonalData(device.diagnostics)
    })

    // A real failure, with the key in the store: still for Sentry
    it('reports a failed restore of the history once, as restore-key-backup, and the callback still resolves', async () => {
      const failure = new Error('restore failed')
      const device = await verifiedDevice({
        hasBackupKey: true,
        restore: () => Promise.reject(failure)
      })

      await expect(device.onVerified()).resolves.toBeUndefined()
      await jest.advanceTimersByTimeAsync(SECOND)

      expect(device.diagnostics.reports).toHaveLength(1)
      expect(device.diagnostics.reports[0]?.error).toBe(failure)
      expect(device.diagnostics.reports[0]?.context.operation).toBe(
        'restore-key-backup'
      )
      noPersonalData(device.diagnostics)
    })

    it('restores the history at once, and waits for nothing, when the backup key is already in the store', async () => {
      const device = await verifiedDevice({ hasBackupKey: true })

      await device.onVerified()
      await jest.advanceTimersByTimeAsync(SECOND)

      expect(device.restoreKeyBackup).toHaveBeenCalledTimes(1)
      expect(device.diagnostics.reports).toEqual([])
      expect(device.pending()).toEqual(device.idle)
    })

    // Issue 1333: the other device sends the backup key after the
    // verification is done; « no key yet » is no error
    describe('while the backup key has not arrived', () => {
      it('reports nothing and does not try to restore the history', async () => {
        const device = await verifiedDevice()

        await expect(device.onVerified()).resolves.toBeUndefined()
        await jest.advanceTimersByTimeAsync(SECOND)

        expect(device.diagnostics.reports).toEqual([])
        expect(device.restoreKeyBackup).not.toHaveBeenCalled()
      })

      it('restores the history once when the key arrives 30 s later', async () => {
        const device = await verifiedDevice()
        await device.onVerified()
        await jest.advanceTimersByTimeAsync(30 * SECOND)
        expect(device.restoreKeyBackup).not.toHaveBeenCalled()

        device.receiveBackupKey()
        await jest.advanceTimersByTimeAsync(SECOND)

        expect(device.restoreKeyBackup).toHaveBeenCalledTimes(1)
        expect(device.diagnostics.reports).toEqual([])
        expect(device.pending()).toEqual(device.idle)
      })

      it('restores the history once when the key arrives while the backup is being checked', async () => {
        let finishCheck = (): void => undefined
        const device = await verifiedDevice({
          checkKeyBackupAndEnable: jest.fn(
            () =>
              new Promise<null>(resolve => {
                finishCheck = () => {
                  resolve(null)
                }
              })
          )
        })
        const done = device.onVerified()
        await jest.advanceTimersByTimeAsync(SECOND)

        device.receiveBackupKey()
        finishCheck()
        await done
        await jest.advanceTimersByTimeAsync(SECOND)

        expect(device.restoreKeyBackup).toHaveBeenCalledTimes(1)
        expect(device.diagnostics.reports).toEqual([])
        expect(device.pending()).toEqual(device.idle)
      })

      it('restores the history once when the device was verified twice before the key arrives', async () => {
        const device = await verifiedDevice()
        await device.onVerified()
        await device.onVerified()

        device.receiveBackupKey()
        await jest.advanceTimersByTimeAsync(SECOND)

        expect(device.restoreKeyBackup).toHaveBeenCalledTimes(1)
        expect(device.diagnostics.reports).toEqual([])
        expect(device.pending()).toEqual(device.idle)
      })

      it('reports a restore that fails once the key arrived, as restore-key-backup', async () => {
        const failure = new Error('backup version not found on server')
        const device = await verifiedDevice({
          restore: () => Promise.reject(failure)
        })
        await device.onVerified()

        device.receiveBackupKey()
        await jest.advanceTimersByTimeAsync(SECOND)

        expect(device.diagnostics.reports).toHaveLength(1)
        expect(device.diagnostics.reports[0]?.error).toBe(failure)
        expect(device.diagnostics.reports[0]?.context.operation).toBe(
          'restore-key-backup'
        )
      })

      // The other device sends no secret, or the account has no key backup.
      // D756, to confirm: the wait ends between 30 s and 10 min
      it('reports nothing and waits no longer when the key has not arrived after 10 min', async () => {
        const device = await verifiedDevice()
        await device.onVerified()

        await jest.advanceTimersByTimeAsync(10 * MINUTE)

        expect(device.restoreKeyBackup).not.toHaveBeenCalled()
        expect(device.diagnostics.reports).toEqual([])
        expect(device.pending()).toEqual(device.idle)
      })

      it('waits no longer once the client stops: a key cached later restores nothing', async () => {
        const device = await verifiedDevice()
        await device.onVerified()

        device.chat.stop()
        expect(device.pending()).toEqual(device.idle)
        device.receiveBackupKey()
        await jest.advanceTimersByTimeAsync(SECOND)

        expect(device.restoreKeyBackup).not.toHaveBeenCalled()
        expect(device.diagnostics.reports).toEqual([])
      })
    })
  })
})
