import {
  createClient,
  EventTimeline,
  EventType,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'

import { readMessages, readRoomInfo } from './readMessages'

const ME = '@me:twake.app'
const PIERRE = '@pierre:twake.app'
const ROOM_ID = '!room:twake.app'

const makeEvent = (
  eventId: string,
  sender: string,
  body: string,
  threadRootId?: string,
  ts = 1
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM_ID,
    sender,
    type: EventType.RoomMessage,
    origin_server_ts: ts,
    content: {
      msgtype: 'm.text',
      body,
      ...(threadRootId && {
        'm.relates_to': { rel_type: 'm.thread', event_id: threadRootId }
      })
    }
  })

const makeRoom = (): Room => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  // What startClient({ threadSupport: true }) sets, without a network
  Object.assign(client, { clientOpts: { threadSupport: true } })
  return new Room(ROOM_ID, client, ME)
}

describe('readMessages', () => {
  it('lists the messages of the main timeline with their author', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        makeEvent('$1', PIERRE, 'hello', undefined, 1),
        makeEvent('$2', ME, 'hi', undefined, 2)
      ],
      { addToState: false }
    )

    const messages = readMessages(room, ME)

    expect(
      messages.map(message => [message.id, message.text, message.isOwn])
    ).toEqual([
      ['$1', 'hello', false],
      ['$2', 'hi', true]
    ])
  })

  it('keeps thread replies out of the timeline and shows the thread card', async () => {
    const room = makeRoom()
    const root = makeEvent('$root', PIERRE, 'azdazdzad')
    await room.addLiveEvents([root], { addToState: false })
    const thread = room.createThread('$root', root, [], false)
    thread.addEvents([makeEvent('$r1', ME, 'reply', '$root', 5)], false)

    const messages = readMessages(room, ME)

    expect(messages.map(message => message.id)).toEqual(['$root'])
    expect(messages[0]?.thread).toMatchObject({
      threadId: '$root',
      title: 'azdazdzad',
      replyCount: 1
    })
  })

  it('shows an edited message once, with its new text', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        makeEvent('$1', ME, 'helo', undefined, 1),
        new MatrixEvent({
          event_id: '$edit',
          room_id: ROOM_ID,
          sender: ME,
          type: EventType.RoomMessage,
          origin_server_ts: 2,
          content: {
            msgtype: 'm.text',
            body: '* hello',
            'm.new_content': { msgtype: 'm.text', body: 'hello' },
            'm.relates_to': { rel_type: 'm.replace', event_id: '$1' }
          }
        })
      ],
      { addToState: false }
    )

    const messages = readMessages(room, ME)

    expect(
      messages.map(message => [message.id, message.text, message.isEdited])
    ).toEqual([['$1', 'hello', true]])
  })

  it('quotes the answered message and drops the quote older clients put in the body', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        makeEvent('$q', PIERRE, 'lunch?', undefined, 1),
        new MatrixEvent({
          event_id: '$a',
          room_id: ROOM_ID,
          sender: ME,
          type: EventType.RoomMessage,
          origin_server_ts: 2,
          content: {
            msgtype: 'm.text',
            body: '> <@pierre:twake.app> lunch?\n\nyes',
            format: 'org.matrix.custom.html',
            formatted_body:
              '<mx-reply><blockquote>lunch?</blockquote></mx-reply>yes',
            'm.relates_to': { 'm.in_reply_to': { event_id: '$q' } }
          }
        })
      ],
      { addToState: false }
    )

    const answer = readMessages(room, ME)[1]

    expect(answer?.text).toBe('yes')
    expect(answer?.html).toBe('yes')
    expect(answer?.replyTo).toEqual({
      messageId: '$q',
      senderName: PIERRE,
      text: 'lunch?'
    })
  })

  it('counts the reactions per emoji and finds the one of the user', async () => {
    const room = makeRoom()
    const react = (id: string, sender: string, key: string): MatrixEvent =>
      new MatrixEvent({
        event_id: id,
        room_id: ROOM_ID,
        sender,
        type: EventType.Reaction,
        origin_server_ts: 3,
        content: {
          'm.relates_to': { rel_type: 'm.annotation', event_id: '$1', key }
        }
      })
    await room.addLiveEvents(
      [
        makeEvent('$1', PIERRE, 'hello'),
        react('$r1', PIERRE, '👍'),
        react('$r2', ME, '👍'),
        react('$r3', PIERRE, '🎉')
      ],
      { addToState: false }
    )

    expect(readMessages(room, ME)[0]?.reactions).toEqual([
      { key: '👍', count: 2, ownReactionId: '$r2' },
      { key: '🎉', count: 1, ownReactionId: null }
    ])
  })

  it('shows no thread card on a message that starts no thread', async () => {
    const room = makeRoom()
    await room.addLiveEvents([makeEvent('$1', PIERRE, 'hello')], {
      addToState: false
    })

    expect(readMessages(room, ME)[0]?.thread).toBe(null)
  })
})

describe('readRoomInfo', () => {
  it('reads the name, the topic and the member count', () => {
    const room = makeRoom()
    room
      .getLiveTimeline()
      .getState(EventTimeline.FORWARDS)
      ?.setStateEvents([
        new MatrixEvent({
          type: 'm.room.name',
          state_key: '',
          sender: ME,
          event_id: '$name',
          room_id: ROOM_ID,
          content: { name: 'B2B Admin Panel' }
        }),
        new MatrixEvent({
          type: 'm.room.topic',
          state_key: '',
          sender: ME,
          event_id: '$topic',
          room_id: ROOM_ID,
          content: { topic: 'People staying in Paris' }
        }),
        new MatrixEvent({
          type: 'm.room.canonical_alias',
          state_key: '',
          sender: ME,
          event_id: '$alias',
          room_id: ROOM_ID,
          content: { alias: '#stayinparis:matrix.org' }
        })
      ])

    room.recalculate()

    expect(readRoomInfo(room, false)).toMatchObject({
      roomId: ROOM_ID,
      name: 'B2B Admin Panel',
      description: 'People staying in Paris',
      shareAlias: '#stayinparis:matrix.org',
      memberCount: 0
    })
  })

  it('has no description nor alias when the room sets none', () => {
    const info = readRoomInfo(makeRoom(), false)

    expect(info.description).toBe(null)
    expect(info.shareAlias).toBe(null)
  })
})
