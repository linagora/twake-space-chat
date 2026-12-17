import { MatrixClient, MatrixHttpApi } from 'matrix-js-sdk'
import type * as SlidingSyncModule from 'matrix-js-sdk/lib/sliding-sync'

import { InMemoryDiagnostics } from '@/adapters/memory/InMemoryDiagnostics'

import { type MatrixCredentials } from './matrixLogin'
import { startMatrixChat } from './startMatrixChat'

/*
 * The meetings associated with a room (lot 3 of « Meetings in Chat », plan
 * of 2026-11-20) are state events `app.twake.chat.meeting`, one per meeting,
 * each under a state key of its own: the sliding sync asks for every one of
 * them, for every room and for the room open on screen, or the info pane of
 * a room would not know its meetings.
 */

/** The state each sliding sync of the client asks for: lists, then rooms. */
const mockRequiredStates: unknown[] = []

jest.mock('matrix-js-sdk/lib/sliding-sync', () => {
  const actual = jest.requireActual<typeof SlidingSyncModule>(
    'matrix-js-sdk/lib/sliding-sync'
  )
  class RecordedSlidingSync extends actual.SlidingSync {
    constructor(...args: ConstructorParameters<typeof actual.SlidingSync>) {
      super(...args)
      const [, lists, roomSubscription] = args
      for (const list of lists.values()) {
        mockRequiredStates.push(list.required_state)
      }
      mockRequiredStates.push(roomSubscription.required_state)
    }
  }
  return { ...actual, SlidingSync: RecordedSlidingSync }
})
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

describe('the state the sliding sync asks for', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  async function start(): Promise<void> {
    const proto = MatrixClient.prototype
    jest.spyOn(proto, 'initRustCrypto').mockResolvedValue(undefined)
    jest.spyOn(proto, 'startClient').mockResolvedValue(undefined)
    jest.spyOn(proto, 'stopClient').mockImplementation(() => undefined)
    jest.spyOn(proto, 'getCrypto').mockReturnValue({
      getOwnDeviceKeys: jest.fn().mockResolvedValue({ ed25519: 'K' })
    } as never)
    jest.spyOn(proto, 'getUserId').mockReturnValue(CREDENTIALS.userId)
    jest.spyOn(proto, 'getDeviceId').mockReturnValue(CREDENTIALS.deviceId)
    jest
      .spyOn(MatrixHttpApi.prototype, 'authedRequest')
      .mockRejectedValue(new Error('offline'))

    await startMatrixChat(CREDENTIALS, {
      useIndexedDB: false,
      diagnostics: new InMemoryDiagnostics()
    })
  }

  it('holds every meeting associated with a room, whatever its state key', async () => {
    await start()

    expect(mockRequiredStates.length).toBeGreaterThan(0)
    for (const requiredState of mockRequiredStates) {
      expect(requiredState).toContainEqual(['app.twake.chat.meeting', '*'])
    }
  })

  // Clément, 2026-12-17: « Mark as done » never showed on dev, even after a
  // reload: the status of each post of a forum is a state event keyed by the
  // post (D949), which the client reads from the room state, so the sliding
  // sync must send every one of them, for every room.
  it('holds the status of every post of a forum, whatever its state key', async () => {
    await start()

    expect(mockRequiredStates.length).toBeGreaterThan(0)
    for (const requiredState of mockRequiredStates) {
      expect(requiredState).toContainEqual(['app.twake.chat.forum_status', '*'])
    }
  })
})
