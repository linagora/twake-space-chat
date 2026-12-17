import { EventEmitter } from 'node:events'

import { MatrixCalls } from './MatrixCalls'

const ROOM_ID = '!room:server'
const BASE = { isVideo: true, isRinging: false, isEncrypted: false }

function setup(): { calls: MatrixCalls; joinRTCSession: jest.Mock } {
  const joinRTCSession = jest.fn()
  const session = Object.assign(new EventEmitter(), {
    joinRTCSession,
    isJoined: () => false
  })
  const room = {
    roomId: ROOM_ID,
    getLiveTimeline: () => ({
      getState: () => ({ maySendStateEvent: () => true })
    })
  }
  const client = {
    on: jest.fn(),
    isInitialSyncComplete: () => false,
    matrixRTC: { on: jest.fn(), getRoomSession: () => session },
    getRoom: () => room,
    getCrypto: () => undefined,
    getUserId: () => '@me:server',
    getDeviceId: () => 'DEVICE'
  } as never
  return {
    calls: new MatrixCalls(client, () => Promise.resolve(null)),
    joinRTCSession
  }
}

const sdkOptions = (joinRTCSession: jest.Mock): Record<string, unknown> =>
  (joinRTCSession.mock.calls[0] as unknown[])[3] as Record<string, unknown>

describe('the notification a call sends when it starts', () => {
  it('without ringing: a plain notification, not a ring', async () => {
    const { calls, joinRTCSession } = setup()

    await calls.saveJoin(ROOM_ID, 'https://focus', { ...BASE, isQuiet: true })

    expect(sdkOptions(joinRTCSession)).toMatchObject({
      notificationType: 'notification'
    })
  })

  it('with « Call »: a ring with its lifetime, as before', async () => {
    const { calls, joinRTCSession } = setup()

    await calls.saveJoin(ROOM_ID, 'https://focus', {
      ...BASE,
      isRinging: true
    })

    expect(sdkOptions(joinRTCSession)).toMatchObject({
      notificationType: 'ring',
      notificationLifetimeMs: expect.any(Number) as number
    })
  })

  it('joining a call that goes on: none', async () => {
    const { calls, joinRTCSession } = setup()

    await calls.saveJoin(ROOM_ID, 'https://focus', BASE)

    expect(sdkOptions(joinRTCSession)).not.toHaveProperty('notificationType')
  })
})
