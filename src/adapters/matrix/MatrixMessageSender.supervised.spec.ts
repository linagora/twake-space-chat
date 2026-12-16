// D945: once the owner takes over a supervised bot account, what they write
// is written « as the bot »: every message carries
// `app.twake.bot.sent_by_owner: true` in its content, so that the bot, its
// agent and the other clients can tell the owner from the agent. A person's
// account never carries it.
import {
  createClient,
  EventTimeline,
  EventType,
  MatrixEvent,
  Method,
  Room,
  type MatrixClient
} from 'matrix-js-sdk'

import { MatrixMessageSender } from './MatrixMessageSender'

const BOT = '@bot.alice.hermes:twake.app'
const BOB = '@bob:twake.app'
const ROOM_ID = '!room:twake.app'
const MARK = 'app.twake.bot.sent_by_owner'

async function senderOf(isSupervised: boolean): Promise<{
  sender: MatrixMessageSender
  sent: Record<string, unknown>[]
}> {
  const client: MatrixClient = createClient({
    baseUrl: 'http://localhost',
    userId: BOT,
    accessToken: 'syt_token'
  })
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const room = new Room(ROOM_ID, client, BOT)
  room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents([
      new MatrixEvent({
        type: EventType.RoomCreate,
        state_key: '',
        sender: BOT,
        event_id: '$create',
        room_id: ROOM_ID,
        content: {}
      })
    ])
  const root = new MatrixEvent({
    event_id: '$root',
    room_id: ROOM_ID,
    sender: BOB,
    type: EventType.RoomMessage,
    origin_server_ts: 1,
    content: { msgtype: 'm.text', body: 'who brings the cake?' }
  })
  const mine = new MatrixEvent({
    event_id: '$mine',
    room_id: ROOM_ID,
    sender: BOT,
    type: EventType.RoomMessage,
    origin_server_ts: 2,
    content: { msgtype: 'm.text', body: 'first draft' }
  })
  await room.addLiveEvents([root, mine], { addToState: false })
  room.createThread('$root', root, [], false)
  client.store.storeRoom(room)
  const sent: Record<string, unknown>[] = []
  jest
    .spyOn(client, 'uploadContent')
    .mockResolvedValue({ content_uri: 'mxc://twake.app/file' })
  jest
    .spyOn(client.http, 'authedRequest')
    .mockImplementation((method, path, _query, body) => {
      if (method === Method.Put && path.includes('/send/')) {
        sent.push(body as Record<string, unknown>)
      }
      return Promise.resolve({ event_id: '$sent' } as never)
    })
  return {
    sender: new MatrixMessageSender(client, () => undefined, { isSupervised }),
    sent
  }
}

afterEach(() => {
  jest.restoreAllMocks()
})

describe('a message written by the owner of a supervised bot account', () => {
  it('carries app.twake.bot.sent_by_owner: true', async () => {
    const { sender, sent } = await senderOf(true)

    const result = await sender.saveMessage(ROOM_ID, 'I took over')

    expect(result.ok).toBe(true)
    expect(sent).toHaveLength(1)
    expect(sent[0]?.body).toBe('I took over')
    expect(sent[0]?.[MARK]).toBe(true)
  })

  it('carries it in a reply of a thread too', async () => {
    const { sender, sent } = await senderOf(true)

    await sender.saveThreadReply(ROOM_ID, '$root', 'me, with candles')

    expect(sent[0]?.[MARK]).toBe(true)
  })

  it('carries it on an attachment', async () => {
    const { sender, sent } = await senderOf(true)

    const result = await sender.saveAttachment(
      ROOM_ID,
      {
        name: 'report.pdf',
        mimeType: 'application/pdf',
        data: new Uint8Array(8)
      },
      null,
      null
    )

    expect(result).toEqual({ ok: true })
    expect(sent).toHaveLength(1)
    expect(sent[0]?.msgtype).toBe('m.file')
    expect(sent[0]?.[MARK]).toBe(true)
  })

  it('carries it on an edit of a message', async () => {
    const { sender, sent } = await senderOf(true)

    const result = await sender.saveEdit(ROOM_ID, '$mine', 'second draft')

    expect(result).toEqual({ ok: true })
    expect(sent).toHaveLength(1)
    expect(sent[0]?.['m.relates_to']).toMatchObject({ rel_type: 'm.replace' })
    expect(sent[0]?.[MARK]).toBe(true)
  })

  it('carries it on the copy of a message into a thread', async () => {
    const { sender, sent } = await senderOf(true)

    const result = await sender.saveCopyToThread(ROOM_ID, '$mine', '$root')

    expect(result.ok).toBe(true)
    expect(sent).toHaveLength(1)
    expect(sent[0]?.[MARK]).toBe(true)
  })

  it('carries it on a reaction', async () => {
    const { sender, sent } = await senderOf(true)

    const result = await sender.saveReaction(ROOM_ID, '$root', '👍')

    expect(result.ok).toBe(true)
    expect(sent).toHaveLength(1)
    expect(sent[0]?.['m.relates_to']).toMatchObject({ key: '👍' })
    expect(sent[0]?.[MARK]).toBe(true)
  })

  it('is not marked on the account of a person', async () => {
    const { sender, sent } = await senderOf(false)

    await sender.saveMessage(ROOM_ID, 'hello')
    await sender.saveThreadReply(ROOM_ID, '$root', 'hi')
    await sender.saveEdit(ROOM_ID, '$mine', 'better')
    await sender.saveAttachment(
      ROOM_ID,
      { name: 'a.pdf', mimeType: 'application/pdf', data: new Uint8Array(8) },
      null,
      null
    )

    expect(sent).toHaveLength(4)
    expect(sent.map(content => MARK in content)).toEqual([
      false,
      false,
      false,
      false
    ])
  })
})
