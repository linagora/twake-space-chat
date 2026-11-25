// Clément, 2026-11-25 (reverses D88 « in a thread nothing changes: replies
// there have no quote »): a reply inside a thread may answer one message of
// that thread, as a reply does in the room. The Matrix spec, « Replies within
// threads »: the event keeps `rel_type: m.thread` to its root and carries
// `m.in_reply_to` to the message it answers, `is_falling_back` false; the
// author answered is mentioned, as `saveMessage` does.
import {
  createClient,
  EventTimeline,
  EventType,
  MatrixEvent,
  Method,
  Room,
  type MatrixClient
} from 'matrix-js-sdk'

import { type OutgoingMessageOptions } from '@/application/ports/ChatRepository'

import { MatrixMessageSender } from './MatrixMessageSender'

const ME = '@me:twake.app'
const BOB = '@bob:twake.app'
const ROOM_ID = '!room:twake.app'

const aMessageEvent = (
  eventId: string,
  sender: string,
  body: string,
  threadRootId?: string
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM_ID,
    sender,
    type: EventType.RoomMessage,
    origin_server_ts: eventId.length,
    content: {
      msgtype: 'm.text',
      body,
      ...(threadRootId && {
        'm.relates_to': {
          rel_type: 'm.thread',
          event_id: threadRootId,
          is_falling_back: true,
          'm.in_reply_to': { event_id: threadRootId }
        }
      })
    }
  })

/**
 * A room of the user, ready to send, with a thread on `$root`: Bob asked,
 * Bob and the user replied. What the server receives is kept in `sent`.
 */
async function senderInThread(): Promise<{
  sender: MatrixMessageSender
  sent: Record<string, unknown>[]
}> {
  const client: MatrixClient = createClient({
    baseUrl: 'http://localhost',
    userId: ME,
    accessToken: 'syt_token'
  })
  // What startClient({ threadSupport: true }) sets, without a sync
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const room = new Room(ROOM_ID, client, ME)
  room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents([
      new MatrixEvent({
        type: EventType.RoomCreate,
        state_key: '',
        sender: ME,
        event_id: '$create',
        room_id: ROOM_ID,
        content: {}
      })
    ])
  const root = aMessageEvent('$root', BOB, 'who brings the cake?')
  await room.addLiveEvents([root], { addToState: false })
  room.createThread('$root', root, [], false)
  const thread = room.getThread('$root')
  for (const reply of [
    aMessageEvent('$bob', BOB, 'not me', '$root'),
    aMessageEvent('$mine', ME, 'I can', '$root')
  ]) {
    thread?.addEvent(reply, false)
  }
  client.store.storeRoom(room)
  const sent: Record<string, unknown>[] = []
  jest
    .spyOn(client.http, 'authedRequest')
    .mockImplementation((method, path, _query, body) => {
      if (method === Method.Put && path.includes('/send/')) {
        sent.push(body as Record<string, unknown>)
      }
      return Promise.resolve({ event_id: '$sent' } as never)
    })
  return { sender: new MatrixMessageSender(client, () => undefined), sent }
}

const relationOf = (content: Record<string, unknown>): unknown =>
  content['m.relates_to']

afterEach(() => {
  jest.restoreAllMocks()
})

describe('MatrixMessageSender.saveThreadReply, a reply that answers a message of the thread', () => {
  it('stays in the thread and quotes the message it answers, not as a fallback', async () => {
    const { sender, sent } = await senderInThread()
    const options: OutgoingMessageOptions = { replyToId: '$bob' }

    const result = await sender.saveThreadReply(
      ROOM_ID,
      '$root',
      'then I will',
      options
    )

    expect(result).toEqual({ ok: true })
    expect(sent).toHaveLength(1)
    expect(relationOf(sent[0] ?? {})).toEqual({
      rel_type: 'm.thread',
      event_id: '$root',
      is_falling_back: false,
      'm.in_reply_to': { event_id: '$bob' }
    })
  })

  it('mentions the author of the message it answers, as a reply in the room does', async () => {
    const { sender, sent } = await senderInThread()
    const options: OutgoingMessageOptions = { replyToId: '$bob' }

    await sender.saveThreadReply(ROOM_ID, '$root', 'then I will', options)

    expect(sent[0]?.['m.mentions']).toEqual({ user_ids: [BOB] })
  })

  it('mentions nobody when the message it answers is the user’s own', async () => {
    const { sender, sent } = await senderInThread()
    const options: OutgoingMessageOptions = { replyToId: '$mine' }

    await sender.saveThreadReply(ROOM_ID, '$root', 'and candles', options)

    expect(relationOf(sent[0] ?? {})).toMatchObject({
      is_falling_back: false,
      'm.in_reply_to': { event_id: '$mine' }
    })
    expect(
      (sent[0]?.['m.mentions'] as { user_ids?: string[] } | undefined)
        ?.user_ids ?? []
    ).not.toContain(ME)
  })
})

describe('MatrixMessageSender.saveThreadReply, a reply that answers nothing', () => {
  it('keeps the fallback for clients without threads: no quote, the last reply as in_reply_to', async () => {
    const { sender, sent } = await senderInThread()

    await sender.saveThreadReply(ROOM_ID, '$root', 'great')

    expect(relationOf(sent[0] ?? {})).toEqual({
      rel_type: 'm.thread',
      event_id: '$root',
      is_falling_back: true,
      'm.in_reply_to': { event_id: '$mine' }
    })
    expect(sent[0]?.['m.mentions']).toEqual({})
  })
})
