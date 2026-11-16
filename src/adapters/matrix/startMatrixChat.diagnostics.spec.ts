import { MatrixClient, MatrixHttpApi } from 'matrix-js-sdk'

import { InMemoryDiagnostics } from '@/adapters/memory/InMemoryDiagnostics'

import { MatrixVerification } from './MatrixVerification'
import { type MatrixCredentials } from './matrixLogin'
import { startMatrixChat } from './startMatrixChat'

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
    async function verifiedCallback(
      crypto: Record<string, unknown>,
      diagnostics: InMemoryDiagnostics
    ): Promise<() => Promise<void>> {
      fakeClient(
        { getOwnDeviceKeys: jest.fn().mockResolvedValue(null), ...crypto },
        jest.fn()
      )
      await startMatrixChat(CREDENTIALS, { useIndexedDB: false, diagnostics })
      return jest.mocked(MatrixVerification).mock.calls[0]?.[1] as never
    }

    it('reports a failed key backup check once, and the callback still resolves', async () => {
      const failure = new Error('backup check failed')
      const diagnostics = new InMemoryDiagnostics()
      const onVerified = await verifiedCallback(
        {
          checkKeyBackupAndEnable: jest.fn().mockRejectedValue(failure),
          restoreKeyBackup: jest.fn().mockResolvedValue(undefined)
        },
        diagnostics
      )

      await expect(onVerified()).resolves.toBeUndefined()

      expect(diagnostics.reports).toHaveLength(1)
      expect(diagnostics.reports[0]?.error).toBe(failure)
      noPersonalData(diagnostics)
    })

    it('reports a failed restore of the history once, and the callback still resolves', async () => {
      const failure = new Error('restore failed')
      const diagnostics = new InMemoryDiagnostics()
      const onVerified = await verifiedCallback(
        {
          checkKeyBackupAndEnable: jest.fn().mockResolvedValue(null),
          restoreKeyBackup: jest.fn().mockRejectedValue(failure)
        },
        diagnostics
      )

      await expect(onVerified()).resolves.toBeUndefined()
      await new Promise(resolve => setTimeout(resolve, 0))

      expect(diagnostics.reports).toHaveLength(1)
      expect(diagnostics.reports[0]?.error).toBe(failure)
      noPersonalData(diagnostics)
    })
  })
})
