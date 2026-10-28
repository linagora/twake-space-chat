import { EventTimeline, type MatrixClient } from 'matrix-js-sdk'

import { MatrixPolls } from './MatrixPolls'

/** A client with one room whose power levels are `levels`. */
function fakeClient(
  levels: Record<string, unknown>,
  { canChange = true, isEncrypted = false, mayEncrypt = true } = {}
): { client: MatrixClient; sent: unknown[][]; requests: unknown[][] } {
  const sent: unknown[][] = []
  const requests: unknown[][] = []
  const state = {
    getStateEvents: () => ({ getContent: () => levels }),
    maySendStateEvent: () => canChange,
    maySendEvent: (type: string) =>
      type === 'm.room.encrypted' ? mayEncrypt : true
  }
  const room = {
    getLiveTimeline: () => ({
      getState: (direction: unknown) =>
        direction === EventTimeline.FORWARDS ? state : undefined
    }),
    hasEncryptionStateEvent: () => isEncrypted
  }
  // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
  const client = {
    getRoom: () => room,
    getUserId: () => '@alice:localhost',
    makeTxnId: () => 'txn',
    sendStateEvent: (...args: unknown[]) => {
      sent.push(args)
      return Promise.resolve({})
    },
    sendEvent: (...args: unknown[]) => {
      sent.push(args)
      return Promise.resolve({})
    },
    http: {
      authedRequest: (...args: unknown[]) => {
        requests.push(args)
        return Promise.resolve({})
      }
    }
  } as unknown as MatrixClient
  return { client, sent, requests }
}

describe('MatrixPolls', () => {
  it('lets everyone vote when a poll starts in a broadcast room', async () => {
    const { client, sent } = fakeClient({
      events_default: 50,
      users_default: 0
    })

    await new MatrixPolls(client).saveStart(
      '!r',
      'Lunch?',
      ['a', 'b'],
      1,
      false
    )

    expect(sent[0]).toEqual([
      '!r',
      'm.room.power_levels',
      expect.objectContaining({
        events: { 'org.matrix.msc3381.poll.response': 0, 'm.poll.response': 0 }
      }),
      ''
    ])
    expect(sent[1]?.[1]).toBe('org.matrix.msc3381.poll.start')
  })

  it('leaves the levels of a discussion alone', async () => {
    const { client, sent } = fakeClient({ events_default: 0, users_default: 0 })

    await new MatrixPolls(client).saveStart(
      '!r',
      'Lunch?',
      ['a', 'b'],
      1,
      false
    )

    expect(sent).toHaveLength(1)
  })

  it('encrypts the vote in an encrypted room where the user may post', async () => {
    const { client, sent, requests } = fakeClient({}, { isEncrypted: true })

    await new MatrixPolls(client).saveResponse('!r', '$poll', ['a'])

    expect(requests).toHaveLength(0)
    expect(sent[0]?.[1]).toBe('org.matrix.msc3381.poll.response')
  })

  it('sends the vote in the clear where only votes are open (a broadcast)', async () => {
    const { client, sent, requests } = fakeClient(
      {},
      { isEncrypted: true, mayEncrypt: false }
    )

    await new MatrixPolls(client).saveResponse('!r', '$poll', ['a'])

    expect(sent).toHaveLength(0)
    expect(requests[0]?.[1]).toContain(
      '/send/org.matrix.msc3381.poll.response/'
    )
  })
})
