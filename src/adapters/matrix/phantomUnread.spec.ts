import { EventType, MatrixEvent, type IContent, type Room } from 'matrix-js-sdk'

import { MatrixRoomListReader } from './MatrixRoomListReader'
import { readMainState } from './readMainState'
import { readMessages, readThreadMessages } from './readMessages'
import { readThreadStates } from './readThreadStates'
import { readThreadSummaries } from './readThreadSummaries'
import { makeEvent, makeRoom, ME, ROOM_ID } from './testing'

const ALICE = '@alice:twake.app'

let counter = 0
const raw = (type: string, content: IContent, extra = {}): MatrixEvent => {
  counter += 1
  return new MatrixEvent({
    event_id: `$phantom${String(counter)}`,
    room_id: ROOM_ID,
    sender: ALICE,
    type,
    origin_server_ts: 1_000_000 + counter,
    content,
    ...extra
  })
}

const POLL_START = {
  'org.matrix.msc3381.poll.start': {
    question: { 'org.matrix.msc1767.text': 'Lunch?' },
    kind: 'org.matrix.msc3381.poll.disclosed',
    max_selections: 1,
    answers: [
      { id: 'a', 'org.matrix.msc1767.text': 'Pizza' },
      { id: 'b', 'org.matrix.msc1767.text': 'Sushi' }
    ]
  },
  'org.matrix.msc1767.text': 'Lunch?'
}

const redacted = (): MatrixEvent => {
  const event = raw(EventType.RoomMessage, { msgtype: 'm.text', body: 'oops' })
  event.makeRedacted(
    new MatrixEvent({
      type: EventType.RoomRedaction,
      sender: ALICE,
      event_id: '$redaction',
      room_id: ROOM_ID,
      redacts: event.getId()
    }),
    makeRoom()
  )
  return event
}

const KINDS: [string, () => MatrixEvent][] = [
  [
    'a text message',
    () => raw(EventType.RoomMessage, { msgtype: 'm.text', body: 'hi' })
  ],
  [
    'a message not decrypted',
    () =>
      raw(EventType.RoomMessageEncrypted, {
        algorithm: 'm.megolm.v1.aes-sha2',
        ciphertext: 'x',
        session_id: 's',
        sender_key: 'k'
      })
  ],
  ['a deleted message', redacted],
  [
    'an edit',
    () =>
      raw(EventType.RoomMessage, {
        msgtype: 'm.text',
        body: '* fixed',
        'm.new_content': { msgtype: 'm.text', body: 'fixed' },
        'm.relates_to': { rel_type: 'm.replace', event_id: '$other' }
      })
  ],
  [
    'a reaction',
    () =>
      raw('m.reaction', {
        'm.relates_to': { rel_type: 'm.annotation', event_id: '$x', key: '+' }
      })
  ],
  ['a poll', () => raw('org.matrix.msc3381.poll.start', POLL_START)],
  [
    'a notice of a bot',
    () => raw(EventType.RoomMessage, { msgtype: 'm.notice', body: 'done' })
  ],
  [
    'a message with an empty body',
    () => raw(EventType.RoomMessage, { msgtype: 'm.text', body: '' })
  ],
  [
    'a message of an unknown kind',
    () => raw(EventType.RoomMessage, { msgtype: 'com.example.new', body: 'x' })
  ],
  [
    'a message without msgtype',
    () => raw(EventType.RoomMessage, { body: 'x' })
  ],
  ['a sticker', () => raw('m.sticker', { body: 'sticker', url: 'mxc://a/b' })],
  [
    'a call invite of the former kind',
    () => raw('m.call.invite', { call_id: 'c', version: '1' })
  ]
]

const inRoom = async (...events: MatrixEvent[]): Promise<Room> => {
  const room = makeRoom()
  room.client.fetchRoomEvent = () =>
    Promise.resolve({
      event_id: '$other',
      room_id: ROOM_ID,
      sender: ME,
      type: EventType.RoomMessage,
      origin_server_ts: 1,
      content: { msgtype: 'm.text', body: 'target' }
    })
  await room.addLiveEvents(events, { addToState: false })
  return room
}

describe('what the main timeline counts as unread against what it lists', () => {
  it.each(KINDS)(
    '%s: counted only if the conversation lists it',
    async (_name, make) => {
      const room = await inRoom(make())

      const counted = readMainState(room, ME).unreadCount
      const listed = readMessages(room, ME).length

      expect(counted).toBeLessThanOrEqual(listed)
    }
  )

  it('a message in a thread belongs to the thread, not to the room count', async () => {
    const room = await inRoom(
      makeEvent('$root', ME, 'start'),
      makeEvent('$reply', ALICE, 'in the thread', '$root')
    )

    expect(readMainState(room, ME).unreadCount).toBe(0)
  })

  it('a message of an ignored person counts for nothing', async () => {
    const room = await inRoom(makeEvent('$1', ALICE, 'hi'))

    expect(readMainState(room, ME, null, id => id === ALICE).unreadCount).toBe(
      0
    )
  })
})

describe('what the threads count as unread against what the thread lists', () => {
  const threadRoom = async (): Promise<Room> => {
    const room = makeRoom()
    const root = makeEvent('$root', ME, 'start')
    await room.addLiveEvents([root], { addToState: false })
    room.createThread('$root', root, [], false)
    const thread = room.getThread('$root')
    for (const reply of [
      makeEvent('$r1', ALICE, 'one', '$root'),
      makeEvent('$r2', ALICE, 'two', '$root')
    ]) {
      thread?.addEvent(reply, false)
    }
    return room
  }

  it('every unread reply of a thread the user follows is in the thread window', async () => {
    const room = await threadRoom()

    const [state] = readThreadStates(room, ME)
    const window = readThreadMessages(room, '$root', ME) ?? []

    expect(state?.isParticipating).toBe(true)
    expect(state?.unreadCount).toBe(2)
    expect(window.filter(message => message.senderId === ALICE)).toHaveLength(2)
  })

  it('a thread that counts is in the list of threads of the room, with its count', async () => {
    const room = await threadRoom()

    expect(readThreadSummaries(room, ME)).toMatchObject([
      { threadId: '$root', isParticipating: true, unread: { unreadCount: 2 } }
    ])
  })
})

describe('a space on the room list', () => {
  it('still counts the unread messages of the space itself', async () => {
    const room = await inRoom(
      new MatrixEvent({
        event_id: '$create',
        room_id: ROOM_ID,
        sender: ALICE,
        type: EventType.RoomCreate,
        state_key: '',
        origin_server_ts: 1,
        content: { creator: ALICE, type: 'm.space' }
      }),
      makeEvent('$1', ALICE, 'a message in the space itself')
    )
    const client = {
      getRoom: () => room,
      getUserId: () => ME,
      getAccountData: () => undefined
    }
    const reader = new MatrixRoomListReader(
      client as never,
      {} as never,
      new Map([
        [
          ROOM_ID,
          {
            room: { id: ROOM_ID, isSpace: true },
            readState: {
              roomId: ROOM_ID,
              main: { unreadCount: 0, mentionCount: 0, latestEventId: null },
              threads: []
            }
          } as never
        ]
      ]),
      {} as never,
      new Map(),
      () => new Map(),
      () => false,
      jest.fn()
    )

    const state = await reader.fetchRoomReadState(ROOM_ID)

    expect(state?.main.unreadCount).toBe(1)
  })
})
