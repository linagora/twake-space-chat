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

// D943: what the owner sends as a supervised bot account carries
// `app.twake.bot.sent_by_owner: true`, a poll as a message.
describe('MatrixPolls on a supervised bot account', () => {
  const MARK = 'app.twake.bot.sent_by_owner'
  it('marks the start of a poll', async () => {
    const { client, sent } = fakeClient({})

    await new MatrixPolls(client, { isSupervised: true }).saveStart(
      '!r',
      'Lunch?',
      ['a', 'b'],
      1,
      false
    )

    expect(sent.at(-1)?.[2]).toMatchObject({ [MARK]: true })
  })

  it('marks the edit of a poll', async () => {
    const { client, sent } = fakeClient({})

    await new MatrixPolls(client, { isSupervised: true }).saveEdit(
      '!r',
      '$poll',
      'Lunch?',
      ['a', 'b'],
      1,
      false
    )

    expect(sent[0]?.[2]).toMatchObject({ [MARK]: true })
  })

  it('marks a vote', async () => {
    const { client, sent } = fakeClient({}, { isEncrypted: false })

    await new MatrixPolls(client, { isSupervised: true }).saveResponse(
      '!r',
      '$poll',
      ['a']
    )

    expect(sent[0]?.[2]).toMatchObject({ [MARK]: true })
  })

  it('marks a vote sent in the clear in an encrypted broadcast', async () => {
    const { client, requests } = fakeClient(
      {},
      { isEncrypted: true, mayEncrypt: false }
    )

    await new MatrixPolls(client, { isSupervised: true }).saveResponse(
      '!r',
      '$poll',
      ['a']
    )

    expect(requests[0]?.[3]).toMatchObject({ [MARK]: true })
  })

  it('marks the end of a poll', async () => {
    const { client, sent } = fakeClient({})

    await new MatrixPolls(client, { isSupervised: true }).saveEnd('!r', '$poll')

    expect(sent[0]?.[2]).toMatchObject({ [MARK]: true })
  })

  it('marks nothing on the account of a person', async () => {
    const { client, sent } = fakeClient({})
    const polls = new MatrixPolls(client)

    await polls.saveStart('!r', 'Lunch?', ['a', 'b'], 1, false)
    await polls.saveResponse('!r', '$poll', ['a'])
    await polls.saveEnd('!r', '$poll')

    expect(sent.map(call => MARK in (call[2] as object))).toEqual([
      false,
      false,
      false
    ])
  })
})
