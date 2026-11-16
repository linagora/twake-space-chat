import { MatrixClient, MatrixError, createClient } from 'matrix-js-sdk'

import { InMemoryDiagnostics } from '@/adapters/memory/InMemoryDiagnostics'

import { MatrixRoomManagement } from './MatrixRoomManagement'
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

// Issue #1202: the 8th nested sub-space fails with an error nobody knows (no
// depth limit in Synapse). Clément, 2026-11-16: « these errors must be
// collected by Sentry ». A room-management action that fails with something
// the app has no word for goes to the diagnostics once, with what helps to
// find the cause (where, errcode, HTTP status, the server's text) and nothing
// that identifies a person or a room. What the user sees does not change.

const UNKNOWN = new MatrixError(
  {
    errcode: 'M_UNKNOWN',
    error: '  Space !deep8:twake.app is too deep, asked by @bob:twake.app  \n'
  },
  400
)

function fakeClient(): MatrixClient {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: '@alice:twake.app'
  })
  jest.spyOn(client, 'getProfileInfo').mockResolvedValue({})
  jest.spyOn(client, 'getRoom').mockReturnValue(null)
  return client
}

function setup(): {
  client: MatrixClient
  diagnostics: InMemoryDiagnostics
  rooms: MatrixRoomManagement
} {
  const client = fakeClient()
  const diagnostics = new InMemoryDiagnostics()
  return {
    client,
    diagnostics,
    rooms: new MatrixRoomManagement(client, diagnostics)
  }
}

function reported(diagnostics: InMemoryDiagnostics): string {
  expect(diagnostics.reports).toHaveLength(1)
  const { error, context } = diagnostics.reports[0] ?? {
    error: undefined,
    context: undefined
  }
  return JSON.stringify([
    context,
    error instanceof Error ? error.message : String(error)
  ])
}

describe('a room-management action that fails with an unknown error', () => {
  it('reports the creation of a channel once, and the user still gets the generic failure', async () => {
    const { client, diagnostics, rooms } = setup()
    jest.spyOn(client, 'createRoom').mockRejectedValue(UNKNOWN)

    await expect(
      rooms.saveRoom({
        name: 'Secret project',
        topic: '',
        kind: 'discussion',
        parentSpaceId: null
      })
    ).resolves.toEqual({ ok: false, error: 'request_failed' })

    expect(diagnostics.reports).toHaveLength(1)
    expect(diagnostics.reports[0]?.context).toEqual({
      area: 'sdk',
      operation: 'create-room'
    })
  })

  it('reports the creation of a space under its own operation name', async () => {
    const { client, diagnostics, rooms } = setup()
    jest.spyOn(client, 'createRoom').mockRejectedValue(UNKNOWN)

    await expect(
      rooms.saveRoom({
        name: 'Level 8',
        topic: '',
        kind: 'space',
        parentSpaceId: null
      })
    ).resolves.toEqual({ ok: false, error: 'request_failed' })

    expect(diagnostics.reports).toHaveLength(1)
    expect(diagnostics.reports[0]?.context).toEqual({
      area: 'sdk',
      operation: 'create-space'
    })
  })

  it('reports a failed invitation once', async () => {
    const { client, diagnostics, rooms } = setup()
    jest.spyOn(client, 'invite').mockRejectedValue(UNKNOWN)

    await expect(
      rooms.saveMemberInvite('!r:twake.app', '@bob:twake.app')
    ).resolves.toEqual({ ok: false, error: 'request_failed' })

    expect(diagnostics.reports).toHaveLength(1)
    expect(diagnostics.reports[0]?.context).toEqual({
      area: 'sdk',
      operation: 'invite-member'
    })
  })

  it('reports the other actions of the same family too (a ban)', async () => {
    const { client, diagnostics, rooms } = setup()
    jest.spyOn(client, 'ban').mockRejectedValue(UNKNOWN)

    await expect(
      rooms.saveMemberBan('!r:twake.app', '@bob:twake.app')
    ).resolves.toEqual({ ok: false, error: 'request_failed' })

    expect(diagnostics.reports).toHaveLength(1)
    expect(diagnostics.reports[0]?.context.area).toBe('sdk')
    expect(diagnostics.reports[0]?.context.operation).toMatch(/\S/)
  })

  it('tells the errcode, the HTTP status and the server text, trimmed', async () => {
    const { client, diagnostics, rooms } = setup()
    jest.spyOn(client, 'createRoom').mockRejectedValue(UNKNOWN)

    await rooms.saveRoom({
      name: 'Level 8',
      topic: '',
      kind: 'space',
      parentSpaceId: null
    })

    const text = reported(diagnostics)
    expect(text).toContain('M_UNKNOWN')
    expect(text).toContain('400')
    expect(text).toContain('is too deep')
    expect(text).not.toMatch(/\\n|\s{2}/)
  })

  it('never carries a room id, a user id, a name or a token', async () => {
    const { client, diagnostics, rooms } = setup()
    jest.spyOn(client, 'createRoom').mockRejectedValue(UNKNOWN)

    await rooms.saveRoom({
      name: 'Secret project',
      topic: 'Confidential topic',
      kind: 'space',
      parentSpaceId: '!parent:twake.app'
    })

    const text = reported(diagnostics)
    expect(text).not.toMatch(/deep8|bob|alice|parent|Secret|Confidential/)
    expect(text).not.toMatch(/[!@#$][\w.=-]+:[\w.-]+/)
  })

  it('keeps the report short when the server sends a long text', async () => {
    const { client, diagnostics, rooms } = setup()
    jest
      .spyOn(client, 'createRoom')
      .mockRejectedValue(
        new MatrixError({ errcode: 'M_UNKNOWN', error: 'x'.repeat(5000) }, 500)
      )

    await rooms.saveRoom({
      name: 'A',
      topic: '',
      kind: 'discussion',
      parentSpaceId: null
    })

    expect(reported(diagnostics).length).toBeLessThan(600)
  })

  it('reports an error that is not from the server (network) too', async () => {
    const { client, diagnostics, rooms } = setup()
    jest.spyOn(client, 'createRoom').mockRejectedValue(new TypeError('offline'))

    await expect(
      rooms.saveRoom({
        name: 'A',
        topic: '',
        kind: 'discussion',
        parentSpaceId: null
      })
    ).resolves.toEqual({ ok: false, error: 'request_failed' })

    expect(diagnostics.reports).toHaveLength(1)
  })

  it('does not turn the unknown errcode into a typed code of its own', async () => {
    const { client, rooms } = setup()
    jest.spyOn(client, 'createRoom').mockRejectedValue(UNKNOWN)

    const result = await rooms.saveRoom({
      name: 'Level 8',
      topic: '',
      kind: 'space',
      parentSpaceId: null
    })

    expect(result).toEqual({ ok: false, error: 'request_failed' })
  })

  it('works without diagnostics', async () => {
    const client = fakeClient()
    jest.spyOn(client, 'createRoom').mockRejectedValue(UNKNOWN)

    await expect(
      new MatrixRoomManagement(client).saveRoom({
        name: 'A',
        topic: '',
        kind: 'discussion',
        parentSpaceId: null
      })
    ).resolves.toEqual({ ok: false, error: 'request_failed' })
  })
})

describe('a failure the app already has a word for is not an unknown one', () => {
  it.each([
    ['an address already taken', 'M_ROOM_IN_USE', 400],
    ['a refusal of the invitee', 'M_INVITE_BLOCKED', 403],
    ['a missing right', 'M_FORBIDDEN', 403],
    ['a room that does not exist', 'M_NOT_FOUND', 404]
  ])('reports nothing for %s', async (_name, errcode, status) => {
    const { client, diagnostics, rooms } = setup()
    jest
      .spyOn(client, 'createRoom')
      .mockRejectedValue(new MatrixError({ errcode, error: 'known' }, status))

    await rooms.saveRoom({
      name: 'A',
      topic: '',
      kind: 'discussion',
      parentSpaceId: null
    })

    expect(diagnostics.reports).toEqual([])
  })
})

describe('the wiring of startMatrixChat', () => {
  const CREDENTIALS: MatrixCredentials = {
    homeserverUrl: 'https://matrix.example.org',
    userId: '@alice:example.org',
    deviceId: 'DEVICE',
    accessToken: 'secret-token'
  }

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('hands its diagnostics to the room management', async () => {
    const proto = MatrixClient.prototype
    jest.spyOn(proto, 'initRustCrypto').mockResolvedValue(undefined)
    jest.spyOn(proto, 'startClient').mockResolvedValue(undefined)
    jest.spyOn(proto, 'stopClient').mockImplementation(() => undefined)
    jest.spyOn(proto, 'getCrypto').mockReturnValue({
      getOwnDeviceKeys: jest.fn().mockResolvedValue(null)
    } as never)
    jest.spyOn(proto, 'getUserId').mockReturnValue(CREDENTIALS.userId)
    jest.spyOn(proto, 'getDeviceId').mockReturnValue(CREDENTIALS.deviceId)
    jest.spyOn(proto, 'createRoom').mockRejectedValue(UNKNOWN)
    const diagnostics = new InMemoryDiagnostics()

    const chat = await startMatrixChat(CREDENTIALS, {
      useIndexedDB: false,
      diagnostics
    })
    await chat.roomManagement.saveRoom({
      name: 'A',
      topic: '',
      kind: 'discussion',
      parentSpaceId: null
    })

    expect(diagnostics.reports).toHaveLength(1)
    expect(diagnostics.reports[0]?.context.operation).toBe('create-room')
  })
})
