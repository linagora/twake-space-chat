import { createClient } from 'matrix-js-sdk'

import { InMemoryDiagnostics } from '@/adapters/memory/InMemoryDiagnostics'

import { type MatrixCredentials } from './matrixLogin'
import { rekeyDevice } from './rekeyDevice'

jest.mock('matrix-js-sdk', () => ({ createClient: jest.fn() }))
jest.mock('./startMatrixChat', () => ({
  cryptoDatabasePrefix: () => 'prefix'
}))

const CREDENTIALS: MatrixCredentials = {
  homeserverUrl: 'https://matrix.example.org',
  userId: '@alice:example.org',
  deviceId: 'DEVICE',
  accessToken: 'secret-token'
}

function clientFailingToStart(failure: Error): unknown {
  return {
    initRustCrypto: jest.fn().mockRejectedValue(failure),
    getCrypto: jest.fn(),
    on: jest.fn(),
    logout: jest.fn(),
    stopClient: jest.fn(),
    clearStores: jest.fn()
  }
}

// Issue 738: a failure of the move to a new device left no trace. The caller
// still gets `false` (the old store stays in use), but the cause goes to the
// diagnostics, with no id, token or key.
describe('rekeyDevice failures', () => {
  it('reports the cause once and still answers false when the crypto cannot start', async () => {
    const failure = new Error('IndexedDB blocked')
    jest
      .mocked(createClient)
      .mockReturnValue(clientFailingToStart(failure) as never)
    const diagnostics = new InMemoryDiagnostics()

    const moved = await rekeyDevice(CREDENTIALS, 10, diagnostics)

    expect(moved).toBe(false)
    expect(diagnostics.reports).toHaveLength(1)
    expect(diagnostics.reports[0]?.error).toBe(failure)
    expect(diagnostics.reports[0]?.context.area).toBe('sdk')
    expect(diagnostics.reports[0]?.context.operation).toEqual(
      expect.any(String)
    )
    expect(JSON.stringify(diagnostics.reports[0]?.context)).not.toMatch(
      /alice|secret|DEVICE|example\.org/
    )
  })

  it('still answers false when no diagnostics are given', async () => {
    jest
      .mocked(createClient)
      .mockReturnValue(clientFailingToStart(new Error('x')) as never)

    await expect(rekeyDevice(CREDENTIALS, 10)).resolves.toBe(false)
  })
})
