// A reply shows the author and the text of the message it answers without any
// click, even when that message is older than the history held here (Clément,
// 2026-12-02: « Message non chargé » in the quote of replies sent from the
// Flutter app). The real client and the real room; only the homeserver is
// played here, so that every request counts.
import {
  ConnectionError,
  createClient,
  Direction,
  EventType,
  type MatrixClient,
  MatrixError,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'
import { SlidingSync } from 'matrix-js-sdk/lib/sliding-sync'

import { type Change } from '@/application/ports/ChatRepository'
import { type Message } from '@/domain/message'

import { MatrixAccountPrefs } from './MatrixAccountPrefs'
import { MatrixChatRepository } from './MatrixChatRepository'
import { MatrixNotificationSettings } from './MatrixNotificationSettings'
import { MatrixRoomManagement } from './MatrixRoomManagement'
import { MatrixTimelines } from './MatrixTimelines'

const ROOM_ID = '!room:twake.app'
const ME = '@alice:twake.app'
const BOB = '@bob:twake.app'
const OLD = '$old'
const ROOT = '$root'

type RawEvent = Record<string, unknown>

const message = (
  id: string,
  ts: number,
  content: Record<string, unknown> = {},
  sender = BOB
): RawEvent => ({
  event_id: id,
  room_id: ROOM_ID,
  sender,
  type: EventType.RoomMessage,
  origin_server_ts: ts,
  content: { msgtype: 'm.text', body: `text of ${id}`, ...content }
})

/** A reply of the room, as the app sends it. */
const replyTo = (id: string, quotedId: string, ts: number): RawEvent =>
  message(
    id,
    ts,
    { 'm.relates_to': { 'm.in_reply_to': { event_id: quotedId } } },
    ME
  )

/** A message of the thread: a quote, or the fallback of older clients. */
const inThread = (
  id: string,
  ts: number,
  quotedId: string,
  isFallingBack: boolean
): RawEvent =>
  message(
    id,
    ts,
    {
      'm.relates_to': {
        rel_type: 'm.thread',
        event_id: ROOT,
        is_falling_back: isFallingBack,
        'm.in_reply_to': { event_id: quotedId }
      }
    },
    ME
  )

const STATE: RawEvent[] = [
  {
    event_id: '$create',
    room_id: ROOM_ID,
    sender: ME,
    type: EventType.RoomCreate,
    state_key: '',
    origin_server_ts: 0,
    content: { creator: ME, room_version: '10' }
  },
  {
    event_id: '$bob',
    room_id: ROOM_ID,
    sender: BOB,
    type: EventType.RoomMember,
    state_key: BOB,
    origin_server_ts: 0,
    content: { membership: 'join', displayname: 'Bob' }
  }
]

interface Setup {
  /** What the sync brought to the main timeline. */
  synced: RawEvent[]
  /** What the sync brought to the thread of the root. */
  thread?: RawEvent[]
  /** What the server alone holds, the oldest first. */
  onServer?: RawEvent[]
  /** The names of the members the server alone knows; it refuses any other. */
  members?: Record<string, string>
  /** Each event is answered a little after the one asked before it. */
  isStaggered?: boolean
}

interface Homeserver {
  client: MatrixClient
  timelines: MatrixTimelines
  notify: jest.Mock
  /** The ids of the single events asked, in order. */
  asked: string[]
  /** The paths of every request, in order. */
  paths: string[]
  /** The next requests fail with this error; null: they succeed again. */
  failWith: (error: Error | null) => void
  /**
   * The next requests (those of the paths given, or all) stay without an
   * answer until the returned call.
   */
  hold: (paths?: RegExp) => () => void
}

/** The member list of a room, or the state of one member. */
const MEMBERS = /\/members$|\/state\/m\.room\.member\//

async function setup({
  synced,
  thread = [],
  onServer = [],
  members = {},
  isStaggered = false
}: Setup): Promise<Homeserver> {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME,
    timelineSupport: true
  })
  // What startClient({ threadSupport: true }) sets, without a network
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const asked: string[] = []
  let failure: Error | null = null
  let gate = Promise.resolve()
  let gated = /./
  const paths: string[] = []

  const answerMembers = (path: string): unknown => {
    const userId = decodeURIComponent(
      /\/state\/m\.room\.member\/([^/]+)$/.exec(path)?.[1] ?? ''
    )
    const contentOf = (id: string): Record<string, unknown> => ({
      membership: 'join',
      displayname: members[id]
    })
    if (userId in members) return contentOf(userId)
    if (userId || Object.keys(members).length === 0) {
      throw new MatrixError({ errcode: 'M_FORBIDDEN' }, 403)
    }
    return {
      chunk: Object.keys(members).map(id => ({
        event_id: `$member-${id}`,
        room_id: ROOM_ID,
        sender: id,
        type: EventType.RoomMember,
        state_key: id,
        origin_server_ts: 0,
        content: contentOf(id)
      }))
    }
  }
  const answer = (path: string): unknown => {
    if (MEMBERS.test(path)) return answerMembers(path)
    if (path.endsWith('/messages')) {
      return { chunk: [...onServer].reverse(), start: 'before', state: [] }
    }
    const eventId = decodeURIComponent(
      /\/event\/([^/]+)$/.exec(path)?.[1] ?? ''
    )
    const event = onServer.find(({ event_id }) => event_id === eventId)
    if (!event) throw new MatrixError({ errcode: 'M_NOT_FOUND' }, 404)
    return event
  }
  jest
    .spyOn(client.http, 'authedRequest')
    .mockImplementation(async (_method, path) => {
      const eventId = /\/event\/([^/]+)$/.exec(path)?.[1]
      paths.push(path)
      if (eventId) asked.push(decodeURIComponent(eventId))
      const error = failure
      const turn = asked.length
      if (gated.test(path)) await gate
      if (isStaggered)
        await new Promise(resolve => setTimeout(resolve, turn * 2))
      if (error) throw error
      return answer(path)
    })

  // Members come lazily, as startMatrixChat asks
  const room = new Room(ROOM_ID, client, ME, {
    timelineSupport: true,
    lazyLoadMembers: true
  })
  const live = room.getLiveTimeline()
  live.initialiseState(STATE.map(event => new MatrixEvent(event)))
  live.setPaginationToken('before', Direction.Backward)
  await room.addLiveEvents(
    synced.map(event => new MatrixEvent(event)),
    { addToState: false }
  )
  client.store.storeRoom(room)
  if (thread.length > 0) {
    room.createThread(ROOT, room.findEventById(ROOT), [], false).addEvents(
      thread.map(event => new MatrixEvent(event)),
      false
    )
    // The updates of a thread just made also notify: they end before the test
    await settle()
  }

  const notify = jest.fn()
  return {
    client,
    timelines: new MatrixTimelines(
      client,
      new MatrixAccountPrefs(client, () => undefined),
      new MatrixNotificationSettings(client),
      notify
    ),
    notify,
    asked,
    paths,
    failWith: error => {
      failure = error
    },
    hold: (held = /./) => {
      gated = held
      let release = (): void => undefined
      gate = new Promise(resolve => {
        release = resolve
      })
      return () => {
        release()
      }
    }
  }
}

/** Lets what runs in the background end: the homeserver answers at once. */
const settle = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 20))

/**
 * The room open on a screen: read once, then again at each signal of the
 * repository, as the screens do, and never without one.
 */
async function openRoom(client: MatrixClient): Promise<{
  signals: (readonly Change[])[]
  messages: () => readonly Message[]
}> {
  const repository = new MatrixChatRepository(
    client,
    new SlidingSync('https://matrix.twake.app', new Map(), {}, client, 30_000)
  )
  const signals: (readonly Change[])[] = []
  let messages: readonly Message[] = []
  const read = async (): Promise<void> => {
    messages = await repository.timelines.fetchRoomMessages(ROOM_ID)
  }
  repository.subscribe(changes => {
    signals.push(changes)
    void read()
  })
  await read()
  return { signals, messages: () => messages }
}

/**
 * The crypto of the device: it decrypts the events it has the keys of, by id,
 * to the content given, and fails on any other as the Rust crypto does.
 */
function withKeysOf(
  client: MatrixClient,
  clear: Record<string, Record<string, unknown>>
): void {
  Object.assign(client, {
    cryptoBackend: {
      isEncryptionEnabledInRoom: () => Promise.resolve(true),
      getEncryptionInfoForEvent: () => Promise.resolve(null),
      decryptEvent: (event: MatrixEvent) => {
        const content = clear[event.getId() ?? '']
        return content
          ? Promise.resolve({
              clearEvent: { type: EventType.RoomMessage, content }
            })
          : Promise.reject(new Error('The sender has not sent the keys'))
      }
    }
  })
}

/** An event as the server holds it once encrypted. */
const encrypted = (
  id: string,
  ts: number,
  more: Record<string, unknown> = {}
): RawEvent => ({
  ...message(id, ts),
  type: EventType.RoomMessageEncrypted,
  content: {
    algorithm: 'm.megolm.v1.aes-sha2',
    ciphertext: 'AwgAE',
    session_id: 'session',
    sender_key: 'key',
    device_id: 'DEVICE'
  },
  ...more
})

const quoteOf = (
  messages: readonly Message[] | null,
  id: string
): Message['replyTo'] | undefined =>
  messages?.find(message => message.id === id)?.replyTo

const NOT_LOADED = { messageId: OLD, senderName: null, text: '' }
const LOADED = {
  messageId: OLD,
  senderId: BOB,
  senderName: 'Bob',
  text: 'text of $old'
}

describe.each([
  {
    place: 'the room',
    held: {
      synced: [replyTo('$reply', OLD, 10), replyTo('$again', OLD, 11)]
    },
    old: message(OLD, 1),
    read: (timelines: MatrixTimelines) => timelines.fetchRoomMessages(ROOM_ID)
  },
  {
    place: 'a thread',
    held: {
      synced: [message(ROOT, 5)],
      thread: [
        inThread('$reply', 10, OLD, false),
        inThread('$again', 11, OLD, false)
      ]
    },
    old: message(OLD, 6, {
      'm.relates_to': { rel_type: 'm.thread', event_id: ROOT }
    }),
    read: (timelines: MatrixTimelines) =>
      timelines.fetchThreadMessages(ROOM_ID, ROOT)
  }
])(
  'MatrixTimelines, a reply in $place to a message not held',
  ({ held, old, read }) => {
    it('is read without waiting for the network, then shows the author and the text', async () => {
      const { timelines, notify, hold } = await setup({
        ...held,
        onServer: [old]
      })
      const release = hold()

      expect(quoteOf(await read(timelines), '$reply')).toEqual(NOT_LOADED)
      await settle()
      expect(notify).not.toHaveBeenCalled()

      release()
      await settle()
      expect(notify).toHaveBeenCalled()
      expect(quoteOf(await read(timelines), '$reply')).toEqual(LOADED)
    })

    it('asks for the message once, for several replies and several reads', async () => {
      const { timelines, asked, hold } = await setup({
        ...held,
        onServer: [old]
      })
      const release = hold()

      await Promise.all([read(timelines), read(timelines)])
      await settle()
      await read(timelines)
      await settle()
      expect(asked).toEqual([OLD])

      release()
      await settle()
      const messages = await read(timelines)
      await settle()
      expect(quoteOf(messages, '$reply')).toEqual(LOADED)
      expect(quoteOf(messages, '$again')).toEqual(LOADED)
      expect(asked).toEqual([OLD])
    })

    it.each([
      ['gone', new MatrixError({ errcode: 'M_NOT_FOUND' }, 404)],
      ['refused', new MatrixError({ errcode: 'M_FORBIDDEN' }, 403)]
    ])(
      'stays as it is when the message is %s, and never asks again',
      async (_case, error) => {
        const { timelines, notify, asked, failWith } = await setup({
          ...held,
          onServer: [old]
        })
        failWith(error)
        await read(timelines)
        await settle()
        // The server would answer now: the refusal was final
        failWith(null)

        await read(timelines)
        await settle()

        expect(quoteOf(await read(timelines), '$reply')).toEqual(NOT_LOADED)
        await settle()
        expect(asked).toEqual([OLD])
        expect(notify).not.toHaveBeenCalled()
      }
    )

    it('asks again at a later read after a network failure, without a loop', async () => {
      const { timelines, notify, asked, failWith } = await setup({
        ...held,
        onServer: [old]
      })
      failWith(new ConnectionError('offline'))
      await read(timelines)
      await settle()
      expect(asked).toEqual([OLD])
      expect(notify).not.toHaveBeenCalled()

      failWith(null)
      expect(quoteOf(await read(timelines), '$reply')).toEqual(NOT_LOADED)
      await settle()

      expect(asked).toEqual([OLD, OLD])
      expect(notify).toHaveBeenCalled()
      expect(quoteOf(await read(timelines), '$reply')).toEqual(LOADED)
    })

    it('says the message was deleted when the server says so', async () => {
      const { timelines } = await setup({
        ...held,
        onServer: [
          {
            ...old,
            content: {},
            unsigned: {
              redacted_because: {
                event_id: '$redaction',
                room_id: ROOM_ID,
                sender: BOB,
                type: EventType.RoomRedaction,
                origin_server_ts: 8,
                redacts: OLD,
                content: {}
              }
            }
          }
        ]
      })

      await read(timelines)
      await settle()

      expect(quoteOf(await read(timelines), '$reply')).toMatchObject({
        messageId: OLD,
        isDeleted: true,
        text: ''
      })
    })

    it('does not list the message among those shown', async () => {
      const { timelines } = await setup({ ...held, onServer: [old] })
      const before = (await read(timelines))?.map(({ id }) => id)
      await settle()

      const after = await read(timelines)

      expect(quoteOf(after, '$reply')).toEqual(LOADED)
      expect(after?.map(({ id }) => id)).toEqual(before)
    })
  }
)

describe('MatrixTimelines, the quote of a reply', () => {
  it('asks nothing for a message held', async () => {
    const { timelines, asked, notify } = await setup({
      synced: [message(OLD, 1), replyTo('$reply', OLD, 10)]
    })

    const messages = await timelines.fetchRoomMessages(ROOM_ID)
    await settle()

    expect(quoteOf(messages, '$reply')).toEqual(LOADED)
    expect(asked).toEqual([])
    expect(notify).not.toHaveBeenCalled()
  })

  it('asks nothing for the fallback of a thread reply', async () => {
    const { timelines, asked, notify } = await setup({
      synced: [message(ROOT, 5)],
      thread: [inThread('$reply', 10, OLD, true)],
      onServer: [message(OLD, 1)]
    })

    const messages = await timelines.fetchThreadMessages(ROOM_ID, ROOT)
    await settle()

    expect(quoteOf(messages, '$reply')).toBeNull()
    expect(asked).toEqual([])
    expect(notify).not.toHaveBeenCalled()
  })

  it('shows the message answered from the Flutter app', async () => {
    const { timelines } = await setup({
      synced: [
        message(
          '$reply',
          10,
          {
            body: `> <${BOB}> text of $old\n\nFrom my phone`,
            format: 'org.matrix.custom.html',
            formatted_body:
              `<mx-reply><blockquote><a href="https://matrix.to/#/${ROOM_ID}/${OLD}">In reply to</a> ` +
              `<a href="https://matrix.to/#/${BOB}">${BOB}</a><br>text of $old</blockquote></mx-reply>From my phone`,
            'm.relates_to': { 'm.in_reply_to': { event_id: OLD } }
          },
          ME
        )
      ],
      onServer: [message(OLD, 1)]
    })

    await timelines.fetchRoomMessages(ROOM_ID)
    await settle()
    const messages = await timelines.fetchRoomMessages(ROOM_ID)

    expect(quoteOf(messages, '$reply')).toEqual(LOADED)
    expect(messages.map(({ text }) => text)).toEqual(['From my phone'])
  })

  it('leaves the history as it was, the message at its place once paged', async () => {
    const { timelines } = await setup({
      synced: [replyTo('$reply', OLD, 10)],
      onServer: [message(OLD, 1), message('$between', 2)]
    })
    await timelines.fetchRoomMessages(ROOM_ID)
    await settle()

    expect(
      quoteOf(await timelines.fetchRoomMessages(ROOM_ID), '$reply')
    ).toEqual(LOADED)
    expect(await timelines.fetchHasOlderMessages(ROOM_ID)).toBe(true)
    expect(await timelines.fetchHasNewerMessages(ROOM_ID)).toBe(false)

    expect(await timelines.saveOlderMessages(ROOM_ID)).toEqual({ ok: true })
    expect(
      (await timelines.fetchRoomMessages(ROOM_ID)).map(({ id }) => id)
    ).toEqual([OLD, '$between', '$reply'])
  })
})

describe('The quotes of a room on screen, fetched in the background', () => {
  const IDS = ['$q1', '$q2', '$q3', '$q4', '$q5']
  const replies = IDS.map((id, index) =>
    replyTo(`$reply-${id}`, id, 10 + index)
  )
  const texts = (messages: readonly Message[]): (string | undefined)[] =>
    IDS.map(id => quoteOf(messages, `$reply-${id}`)?.text)

  it('are signalled once for all, not once each', async () => {
    const { client, asked } = await setup({
      synced: replies,
      onServer: IDS.map((id, index) => message(id, index)),
      isStaggered: true
    })

    const { signals, messages } = await openRoom(client)
    await settle()
    await settle()

    expect(asked).toEqual(IDS)
    expect(texts(messages())).toEqual(IDS.map(id => `text of ${id}`))
    expect(signals).toHaveLength(1)
  })

  it('are signalled once when one of them is gone', async () => {
    const { client } = await setup({
      synced: replies,
      onServer: IDS.slice(0, 4).map((id, index) => message(id, index)),
      isStaggered: true
    })

    const { signals, messages } = await openRoom(client)
    await settle()
    await settle()

    expect(texts(messages())).toEqual([
      ...IDS.slice(0, 4).map(id => `text of ${id}`),
      ''
    ])
    expect(signals).toHaveLength(1)
  })

  it('have only their room read again', async () => {
    const { client } = await setup({
      synced: [replyTo('$reply', OLD, 10)],
      onServer: [message(OLD, 1)]
    })

    const { signals } = await openRoom(client)
    await settle()

    expect(signals).toEqual([[{ kind: 'timeline', roomId: ROOM_ID }]])
  })
})

describe('The quote of someone the room does not hold among its members', () => {
  const CAROL = '@carol:twake.app'
  const held = {
    synced: [replyTo('$reply', OLD, 10)],
    onServer: [message(OLD, 1, {}, CAROL)]
  }

  it('shows their display name', async () => {
    const { client } = await setup({ ...held, members: { [CAROL]: 'Carol' } })

    const { messages } = await openRoom(client)
    await settle()
    await settle()

    expect(quoteOf(messages(), '$reply')).toEqual({
      messageId: OLD,
      senderId: CAROL,
      senderName: 'Carol',
      text: 'text of $old'
    })
  })

  it('shows their display name when the members the composer asks for come after the quote', async () => {
    const { client, hold } = await setup({
      ...held,
      members: { [CAROL]: 'Carol' }
    })
    const release = hold(MEMBERS)

    const { messages } = await openRoom(client)
    const loaded = new MatrixRoomManagement(client).fetchMembers(ROOM_ID)
    await settle()
    release()
    await loaded
    await settle()

    expect(quoteOf(messages(), '$reply')).toMatchObject({
      senderName: 'Carol',
      text: 'text of $old'
    })
  })

  it('keeps their Matrix id when the server refuses to name them, without asking in a loop', async () => {
    const { client, paths } = await setup(held)

    const { messages } = await openRoom(client)
    await settle()
    const asked = paths.length
    await settle()

    expect(quoteOf(messages(), '$reply')).toMatchObject({
      senderId: CAROL,
      senderName: CAROL,
      text: 'text of $old'
    })
    expect(paths).toHaveLength(asked)
  })
})

describe('The quote of an encrypted message', () => {
  it('shows its text, decrypted', async () => {
    const { client } = await setup({
      synced: [replyTo('$reply', OLD, 10)],
      onServer: [encrypted(OLD, 1)]
    })
    withKeysOf(client, { [OLD]: { msgtype: 'm.text', body: 'text of $old' } })

    const { messages } = await openRoom(client)
    await settle()

    expect(quoteOf(messages(), '$reply')).toEqual(LOADED)
  })

  it('shows its author alone when its key is missing', async () => {
    const { client } = await setup({
      synced: [replyTo('$reply', OLD, 10)],
      onServer: [encrypted(OLD, 1)]
    })
    withKeysOf(client, {})

    const { messages } = await openRoom(client)
    await settle()

    expect(quoteOf(messages(), '$reply')).toEqual({ ...LOADED, text: '' })
  })
})

describe('The quote of a message edited before it was fetched', () => {
  const edit = {
    msgtype: 'm.text',
    body: '* latest text',
    'm.new_content': { msgtype: 'm.text', body: 'latest text' },
    'm.relates_to': { rel_type: 'm.replace', event_id: OLD }
  }

  it('shows its latest text', async () => {
    const { client } = await setup({
      synced: [replyTo('$reply', OLD, 10)],
      onServer: [
        {
          ...message(OLD, 1),
          unsigned: {
            'm.relations': { 'm.replace': message('$edit', 2, edit) }
          }
        }
      ]
    })

    const { messages } = await openRoom(client)
    await settle()

    expect(quoteOf(messages(), '$reply')).toEqual({
      ...LOADED,
      text: 'latest text'
    })
  })

  it('shows its latest text when it is encrypted', async () => {
    const { client } = await setup({
      synced: [replyTo('$reply', OLD, 10)],
      onServer: [
        encrypted(OLD, 1, {
          unsigned: { 'm.relations': { 'm.replace': encrypted('$edit', 2) } }
        })
      ]
    })
    withKeysOf(client, {
      [OLD]: { msgtype: 'm.text', body: 'text of $old' },
      $edit: edit
    })

    const { messages } = await openRoom(client)
    await settle()

    expect(quoteOf(messages(), '$reply')).toEqual({
      ...LOADED,
      text: 'latest text'
    })
  })
})
