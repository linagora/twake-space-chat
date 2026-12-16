import { MatrixCalls } from './MatrixCalls'

// D944: the root of the thread of a call, written by the owner of a
// supervised bot account, carries `app.twake.bot.sent_by_owner: true` like
// every message the owner writes as the bot. A person's root never does.
const ROOM_ID = '!room:server'
const MARK = 'app.twake.bot.sent_by_owner'

function setup(isSupervised: boolean): {
  calls: MatrixCalls
  sent: Record<string, unknown>[]
} {
  const sent: Record<string, unknown>[] = []
  const room = {
    roomId: ROOM_ID,
    getLiveTimeline: () => ({
      getState: () => ({ maySendEvent: () => true })
    })
  }
  const client = {
    on: jest.fn(),
    isInitialSyncComplete: () => false,
    matrixRTC: { on: jest.fn(), getRoomSession: () => ({ on: jest.fn() }) },
    getRoom: () => room,
    getRooms: () => [room],
    getCrypto: () => undefined,
    getUserId: () => '@bot.alice.hermes:server',
    getDeviceId: () => 'DEVICE',
    makeTxnId: () => 'txn',
    sendEvent: (_room: string, _type: string, content: unknown) => {
      sent.push(content as Record<string, unknown>)
      return Promise.resolve({ event_id: '$root' })
    },
    http: {
      authedRequest: (
        _method: unknown,
        _path: string,
        _query: unknown,
        body: unknown
      ) => {
        sent.push(body as Record<string, unknown>)
        return Promise.resolve({ event_id: '$root' })
      }
    }
  } as never
  return {
    calls: new MatrixCalls(client, () => Promise.resolve(null), undefined, {
      isSupervised
    }),
    sent
  }
}

describe('the root of the thread of a call', () => {
  it('is marked as sent by the owner on a supervised bot account', async () => {
    const { calls, sent } = setup(true)

    await calls.saveCallThreadRoot(ROOM_ID, 'Call')

    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ body: 'Call', [MARK]: true })
  })

  it('is not marked on the account of a person', async () => {
    const { calls, sent } = setup(false)

    await calls.saveCallThreadRoot(ROOM_ID, 'Call')

    expect(sent).toHaveLength(1)
    expect(MARK in (sent[0] ?? {})).toBe(false)
  })
})
