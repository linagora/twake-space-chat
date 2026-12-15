import {
  EventTimeline,
  EventType,
  MatrixEvent,
  type Room,
  type RoomMember
} from 'matrix-js-sdk'
import { DecryptionFailureCode } from 'matrix-js-sdk/lib/crypto-api'

import { type RoomPreview } from '@/domain/roomPreview'

import {
  findLastMessage,
  findLastReactionToMe,
  readMessages,
  readPinnedIds,
  readRoomInfo,
  readRoomPreview,
  readThreadMessages,
  readVersionText,
  toForwardedContent,
  toMessage
} from './readMessages'
import { makeEvent, makeRoom, makeSpaceRoom, ME, ROOM_ID } from './testing'

const PIERRE = '@pierre:twake.app'

/** Pierre's member event in the current state of the room. */
const setPierre = (room: Room, eventId: string, content: object): void =>
  room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents([
      new MatrixEvent({
        type: EventType.RoomMember,
        state_key: PIERRE,
        sender: PIERRE,
        event_id: eventId,
        room_id: ROOM_ID,
        content: { membership: 'join', ...content }
      })
    ])

/** A reply (`m.in_reply_to`), in a thread only when `relatesTo` says so. */
const makeReply = (
  eventId: string,
  sender: string,
  answeredId: string,
  ts: number,
  relatesTo: object = {}
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM_ID,
    sender,
    type: EventType.RoomMessage,
    origin_server_ts: ts,
    content: {
      msgtype: 'm.text',
      body: `reply ${eventId}`,
      'm.relates_to': {
        'm.in_reply_to': { event_id: answeredId },
        ...relatesTo
      }
    }
  })

/** Pierre's message `$A` starts a thread: one reply in it, by Pierre. */
async function roomWithThreadOnA(): Promise<Room> {
  const room = makeRoom()
  const root = makeEvent('$A', PIERRE, 'shall we ship?', undefined, 1)
  await room.addLiveEvents([root], { addToState: false })
  room
    .createThread('$A', root, [], false)
    .addEvents([makeEvent('$inThread', PIERRE, 'friday', '$A', 2)], false)
  return room
}

/** Pierre wrote as « Pierre », no picture, then set a picture and a new name. */
async function roomWherePierreChangedAfterWriting(): Promise<Room> {
  const room = makeRoom()
  setPierre(room, '$join', { displayname: 'Pierre' })
  await room.addLiveEvents([makeEvent('$1', PIERRE, 'hello', undefined, 2)], {
    addToState: false
  })
  setPierre(room, '$photo', {
    displayname: 'Pierre Martin',
    avatar_url: 'mxc://twake.app/pierre-photo'
  })
  return room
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

  // « IA de Clément » is @cguyon-bot: its messages carry the « Bot » badge
  it('marks a message of an account whose id ends in « -bot » as from a bot, not one of a person', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        makeEvent('$1', '@cguyon-bot:linagora.com', 'Bonjour', undefined, 1),
        makeEvent('$2', '@robot:linagora.com', 'hi', undefined, 2)
      ],
      { addToState: false }
    )

    expect(readMessages(room, ME).map(message => message.isFromBot)).toEqual([
      true,
      false
    ])
  })

  it('names the author of an event outside the timeline by its room member', () => {
    const room = makeRoom()
    setPierre(room, '$join', { displayname: 'Pierre' })

    // Fetched alone (a pin): no `sender`, as it is not in the timeline
    const message = toMessage(
      makeEvent('$1', PIERRE, 'pinned', undefined, 1),
      room,
      ME,
      null
    )

    expect(message.senderName).toBe('Pierre')
  })

  it('shows the current picture and name of the author, set after the message', async () => {
    const room = await roomWherePierreChangedAfterWriting()

    expect(readMessages(room, ME)[0]).toMatchObject({
      senderName: 'Pierre Martin',
      senderAvatarUrl: 'mxc://twake.app/pierre-photo'
    })
  })

  it('shows the picture and name the message carries when the room has no member for its author', async () => {
    const room = makeRoom()
    setPierre(room, '$join', {
      displayname: 'Pierre',
      avatar_url: 'mxc://twake.app/old-photo'
    })
    await room.addLiveEvents([makeEvent('$1', PIERRE, 'hello')], {
      addToState: false
    })
    // Pierre is no longer among the members the room knows
    jest.spyOn(room, 'getMember').mockReturnValue(null)

    expect(readMessages(room, ME)[0]).toMatchObject({
      senderName: 'Pierre',
      senderAvatarUrl: 'mxc://twake.app/old-photo'
    })
  })

  it('names the author of the last message by their current name in the room list', async () => {
    const room = await roomWherePierreChangedAfterWriting()
    const event = findLastMessage(room)

    expect(event && readRoomPreview(event, room, ME).senderName).toBe(
      'Pierre Martin'
    )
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

  // Thread membership is the m.thread relation (spec): a plain reply to a
  // thread root is a message of the main timeline, and so is a reply to it
  it('shows a plain reply to the root of a thread in the conversation, and the reply quoting it', async () => {
    const room = await roomWithThreadOnA()
    await room.addLiveEvents([makeReply('$B', ME, '$A', 3)], {
      addToState: false
    })
    await room.addLiveEvents([makeReply('$C', PIERRE, '$B', 4)], {
      addToState: false
    })

    const messages = readMessages(room, ME)

    expect(messages.map(message => message.id)).toEqual(['$A', '$B', '$C'])
    expect(messages[2]?.replyTo?.messageId).toBe('$B')
  })

  it('keeps a plain reply to the root of a thread out of the thread window', async () => {
    const room = await roomWithThreadOnA()
    await room.addLiveEvents([makeReply('$B', ME, '$A', 3)], {
      addToState: false
    })

    expect(
      readThreadMessages(room, '$A', ME)?.map(message => message.id)
    ).toEqual(['$A', '$inThread'])
  })

  it('keeps a reply sent in the thread of a root out of the conversation, with its reply fallback', async () => {
    const room = await roomWithThreadOnA()
    await room.addLiveEvents(
      [
        makeReply('$inThread2', ME, '$inThread', 3, {
          rel_type: 'm.thread',
          event_id: '$A',
          is_falling_back: true
        })
      ],
      { addToState: false }
    )

    expect(readMessages(room, ME).map(message => message.id)).toEqual(['$A'])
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
      senderId: PIERRE,
      senderName: PIERRE,
      text: 'lunch?'
    })
  })

  it('gives the quote the picture of its author as he is now in the room', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        makeEvent('$q', PIERRE, 'lunch?', undefined, 1),
        makeReply('$a', ME, '$q', 2)
      ],
      { addToState: false }
    )
    setPierre(room, '$photo', { avatar_url: 'mxc://server/picture' })

    expect(readMessages(room, ME)[1]?.replyTo?.senderAvatarUrl).toBe(
      'mxc://server/picture'
    )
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
      {
        key: '👍',
        count: 2,
        ownReactionId: '$r2',
        // No member event in this room: the ids stand for the names
        senders: [
          { userId: PIERRE, name: PIERRE, avatarUrl: null },
          { userId: ME, name: ME, avatarUrl: null }
        ]
      },
      {
        key: '🎉',
        count: 1,
        ownReactionId: null,
        senders: [{ userId: PIERRE, name: PIERRE, avatarUrl: null }]
      }
    ])
  })

  it('shows no reaction on a deleted message, and a reply to it quotes it as deleted', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        new MatrixEvent({
          event_id: '$gone',
          room_id: ROOM_ID,
          sender: PIERRE,
          type: EventType.RoomMessage,
          origin_server_ts: 1,
          content: {},
          unsigned: {
            redacted_because: {
              event_id: '$redaction',
              type: 'm.room.redaction',
              sender: PIERRE,
              content: {},
              origin_server_ts: 1,
              unsigned: {}
            }
          }
        }),
        new MatrixEvent({
          event_id: '$r',
          room_id: ROOM_ID,
          sender: ME,
          type: EventType.Reaction,
          origin_server_ts: 2,
          content: {
            'm.relates_to': {
              rel_type: 'm.annotation',
              event_id: '$gone',
              key: '👍'
            }
          }
        }),
        new MatrixEvent({
          event_id: '$a',
          room_id: ROOM_ID,
          sender: ME,
          type: EventType.RoomMessage,
          origin_server_ts: 3,
          content: {
            msgtype: 'm.text',
            body: 'yes',
            'm.relates_to': { 'm.in_reply_to': { event_id: '$gone' } }
          }
        })
      ],
      { addToState: false }
    )

    const [gone, answer] = readMessages(room, ME)

    expect(gone?.reactions).toEqual([])
    expect(answer?.replyTo).toMatchObject({
      messageId: '$gone',
      text: '',
      isDeleted: true
    })
  })

  describe('the quote of an attachment', () => {
    const quoteOf = async (
      quotedContent: object,
      failDecryption = false
    ): Promise<unknown> => {
      const room = makeRoom()
      const quoted = new MatrixEvent({
        event_id: '$q',
        room_id: ROOM_ID,
        sender: PIERRE,
        type: EventType.RoomMessage,
        origin_server_ts: 1,
        content: quotedContent
      })
      if (failDecryption) {
        jest.spyOn(quoted, 'isDecryptionFailure').mockReturnValue(true)
      }
      await room.addLiveEvents(
        [
          quoted,
          new MatrixEvent({
            event_id: '$a',
            room_id: ROOM_ID,
            sender: ME,
            type: EventType.RoomMessage,
            origin_server_ts: 2,
            content: {
              msgtype: 'm.text',
              body: 'nice',
              'm.relates_to': { 'm.in_reply_to': { event_id: '$q' } }
            }
          })
        ],
        { addToState: false }
      )
      return readMessages(room, ME)[1]?.replyTo
    }

    it('reads the name of an image without caption whose body is empty', async () => {
      const replyTo = await quoteOf({
        msgtype: 'm.image',
        body: '',
        filename: 'sunset.png',
        url: 'mxc://twake.app/sunset',
        info: { mimetype: 'image/png' }
      })

      expect(replyTo).toMatchObject({ messageId: '$q', text: 'sunset.png' })
    })

    it('reads the name of an image whose body is its file name', async () => {
      const replyTo = await quoteOf({
        msgtype: 'm.image',
        body: 'sunset.png',
        url: 'mxc://twake.app/sunset',
        info: { mimetype: 'image/png' }
      })

      expect(replyTo).toMatchObject({ text: 'sunset.png' })
    })

    it('keeps the caption of an image that has one', async () => {
      const replyTo = await quoteOf({
        msgtype: 'm.image',
        body: 'The sunset',
        filename: 'sunset.png',
        url: 'mxc://twake.app/sunset',
        info: { mimetype: 'image/png' }
      })

      expect(replyTo).toMatchObject({ text: 'The sunset' })
    })

    it('leaves the quote of a message not decrypted empty', async () => {
      const replyTo = await quoteOf(
        { msgtype: 'm.image', body: '', filename: 'sunset.png' },
        true
      )

      expect(replyTo).toMatchObject({ messageId: '$q', text: '' })
    })
  })

  it('shows no thread card on a message that starts no thread', async () => {
    const room = makeRoom()
    await room.addLiveEvents([makeEvent('$1', PIERRE, 'hello')], {
      addToState: false
    })

    expect(readMessages(room, ME)[0]?.thread).toBe(null)
  })

  it('reads the yes/no question marked in a message, and tells a broken mark from none', async () => {
    const room = makeRoom()
    const marked = (eventId: string, mark: unknown): MatrixEvent =>
      new MatrixEvent({
        event_id: eventId,
        room_id: ROOM_ID,
        sender: PIERRE,
        type: EventType.RoomMessage,
        origin_server_ts: 1,
        content: {
          msgtype: 'm.text',
          body: 'Shall I send it?',
          'app.twake.assistant.question': mark
        }
      })
    await room.addLiveEvents(
      [
        marked('$asked', { id: 'q1', expires_ts: 1_760_000_000_000 }),
        marked('$no-expiry', { id: 'q2' }),
        marked('$no-id', { id: '', expires_ts: 1_760_000_000_000 }),
        marked('$not-a-record', 'yes'),
        makeEvent('$plain', PIERRE, 'hello')
      ],
      { addToState: false }
    )

    expect(
      readMessages(room, ME).map(message => [message.id, message.question])
    ).toEqual([
      ['$asked', { id: 'q1', expiresAt: 1_760_000_000_000 }],
      ['$no-expiry', 'malformed'],
      ['$no-id', 'malformed'],
      ['$not-a-record', 'malformed'],
      ['$plain', undefined]
    ])
  })

  it('keeps a line for a deleted message, a broken poll, a sticker and an empty one, and draws a poll', async () => {
    const room = makeRoom()
    const event = (
      eventId: string,
      type: string,
      content: Record<string, unknown>,
      unsigned = {}
    ): MatrixEvent =>
      new MatrixEvent({
        event_id: eventId,
        room_id: ROOM_ID,
        sender: PIERRE,
        type,
        origin_server_ts: 1,
        content,
        unsigned
      })
    await room.addLiveEvents(
      [
        event(
          '$del',
          EventType.RoomMessage,
          {},
          {
            redacted_because: {
              event_id: '$redaction',
              type: 'm.room.redaction',
              sender: PIERRE,
              content: {},
              origin_server_ts: 1,
              unsigned: {}
            }
          }
        ),
        event('$poll', 'org.matrix.msc3381.poll.start', { body: 'Lunch?' }),
        event('$lunch', 'org.matrix.msc3381.poll.start', {
          'org.matrix.msc3381.poll.start': {
            question: { 'org.matrix.msc1767.text': 'Lunch?' },
            kind: 'org.matrix.msc3381.poll.disclosed',
            answers: [
              { id: 'a', 'org.matrix.msc1767.text': 'Pizza' },
              { id: 'b', 'org.matrix.msc1767.text': 'Sushi' }
            ]
          }
        }),
        event('$sticker', 'm.sticker', { body: 'cat', url: 'mxc://x/y' }),
        event('$invite', 'm.call.invite', { call_id: 'c', version: 1 }),
        event('$empty', EventType.RoomMessage, { msgtype: 'm.text' }),
        event('$vote', 'org.matrix.msc3381.poll.response', {}),
        makeEvent('$text', PIERRE, 'Lebanese it is!')
      ],
      { addToState: false }
    )

    expect(
      readMessages(room, ME).map(message => [
        message.id,
        message.notice,
        message.text
      ])
    ).toEqual([
      ['$del', 'deleted', ''],
      ['$poll', 'unsupported', ''],
      ['$lunch', null, 'Lunch?'],
      ['$sticker', 'unsupported', ''],
      ['$invite', 'legacyCall', ''],
      ['$empty', 'unsupported', ''],
      ['$text', null, 'Lebanese it is!']
    ])
  })

  it('draws a file sent with an empty body, as the Twake Flutter client sends one without a caption', async () => {
    const room = makeRoom()
    const event = (
      eventId: string,
      content: Record<string, unknown>
    ): MatrixEvent =>
      new MatrixEvent({
        event_id: eventId,
        room_id: ROOM_ID,
        sender: PIERRE,
        type: EventType.RoomMessage,
        origin_server_ts: 1,
        content
      })
    await room.addLiveEvents(
      [
        event('$flutter', {
          msgtype: 'm.video',
          body: '',
          filename: 'VID_20261022.mp4',
          url: 'mxc://x/video',
          info: { mimetype: 'video/mp4', size: 1000, w: 720, h: 1280 }
        }),
        event('$nameless', {
          msgtype: 'm.image',
          body: '',
          file: { url: 'mxc://x/image', v: 'v2' },
          info: { mimetype: 'image/jpeg' }
        }),
        event('$nofile', { msgtype: 'm.video', body: '' })
      ],
      { addToState: false }
    )

    expect(
      readMessages(room, ME).map(message => [
        message.id,
        message.notice,
        message.text,
        message.attachment?.kind,
        message.attachment?.name
      ])
    ).toEqual([
      ['$flutter', null, '', 'video', 'VID_20261022.mp4'],
      ['$nameless', null, '', 'image', 'image'],
      ['$nofile', 'unsupported', '', undefined, undefined]
    ])
  })

  it('maps the decryption failure code to a reason', async () => {
    const room = makeRoom()
    const codes = {
      $a: DecryptionFailureCode.MEGOLM_UNKNOWN_INBOUND_SESSION_ID,
      $b: DecryptionFailureCode.HISTORICAL_MESSAGE_WORKING_BACKUP,
      $c: DecryptionFailureCode.HISTORICAL_MESSAGE_USER_NOT_JOINED,
      $d: DecryptionFailureCode.MEGOLM_KEY_WITHHELD
    }
    const events = Object.entries(codes).map(([id, code], index) => {
      const event = new MatrixEvent({
        event_id: id,
        room_id: ROOM_ID,
        sender: PIERRE,
        type: EventType.RoomMessageEncrypted,
        origin_server_ts: index + 1,
        content: { algorithm: 'm.megolm.v1.aes-sha2', ciphertext: 'secret' }
      })
      jest.spyOn(event, 'isDecryptionFailure').mockReturnValue(true)
      jest.spyOn(event, 'decryptionFailureReason', 'get').mockReturnValue(code)
      return event
    })
    await room.addLiveEvents(events, { addToState: false })

    expect(
      readMessages(room, ME).map(message => [message.id, message.undecryptable])
    ).toEqual([
      ['$a', 'missing_keys'],
      ['$b', 'historical'],
      ['$c', 'before_joined'],
      ['$d', 'withheld']
    ])
  })

  it('says an encrypted message not read yet is missing its keys', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        new MatrixEvent({
          event_id: '$enc',
          room_id: ROOM_ID,
          sender: PIERRE,
          type: EventType.RoomMessageEncrypted,
          origin_server_ts: 1,
          content: { algorithm: 'm.megolm.v1.aes-sha2', ciphertext: 'secret' }
        })
      ],
      { addToState: false }
    )

    expect(
      readMessages(room, ME).map(message => [
        message.id,
        message.undecryptable,
        message.notice
      ])
    ).toEqual([['$enc', 'missing_keys', null]])
  })

  it('shows a deleted encrypted event as deleted, never as unreadable', async () => {
    const room = makeRoom()
    // Read here, then deleted by its sender, as an assistant does with its 👀
    // once it has answered
    const relation = { rel_type: 'm.annotation', event_id: '$q', key: '👀' }
    const eyes = new MatrixEvent({
      event_id: '$eyes',
      room_id: ROOM_ID,
      sender: PIERRE,
      type: EventType.Reaction,
      origin_server_ts: 2,
      content: { 'm.relates_to': relation }
    })
    eyes.makeEncrypted(
      EventType.RoomMessageEncrypted,
      {
        algorithm: 'm.megolm.v1.aes-sha2',
        ciphertext: 'secret',
        'm.relates_to': relation
      },
      'sender-curve25519-key',
      'sender-ed25519-key'
    )
    await room.addLiveEvents(
      [
        makeEvent('$q', ME, 'weather tomorrow?', undefined, 1),
        eyes,
        // Deleted before this device saw it: Synapse strips all its content
        new MatrixEvent({
          event_id: '$gone',
          room_id: ROOM_ID,
          sender: PIERRE,
          type: EventType.RoomMessageEncrypted,
          origin_server_ts: 3,
          content: {},
          unsigned: {
            redacted_because: {
              event_id: '$redaction',
              type: EventType.RoomRedaction,
              sender: PIERRE,
              origin_server_ts: 4,
              content: {},
              unsigned: {}
            }
          }
        }),
        new MatrixEvent({
          event_id: '$undo',
          room_id: ROOM_ID,
          sender: PIERRE,
          type: EventType.RoomRedaction,
          origin_server_ts: 5,
          redacts: '$eyes',
          content: {}
        })
      ],
      { addToState: false }
    )

    expect(
      readMessages(room, ME).map(message => [
        message.id,
        message.undecryptable,
        message.notice,
        message.text
      ])
    ).toEqual([
      ['$q', null, null, 'weather tomorrow?'],
      // The SDK drops what it decrypted: nothing says it was a reaction
      ['$eyes', null, 'deleted', ''],
      ['$gone', null, 'deleted', '']
    ])
  })
})

describe('readMessages, an action and a call notice', () => {
  const eventWith = (content: Record<string, unknown>): MatrixEvent =>
    new MatrixEvent({
      event_id: '$e',
      room_id: ROOM_ID,
      sender: PIERRE,
      type: EventType.RoomMessage,
      origin_server_ts: 1,
      content
    })

  it('marks a `/me` as an action, in the message and in the preview', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [eventWith({ msgtype: 'm.emote', body: 'waves' })],
      {
        addToState: false
      }
    )

    expect(readMessages(room, ME)[0]).toMatchObject({
      text: 'waves',
      isEmote: true
    })
    const event = findLastMessage(room)
    expect(event && readRoomPreview(event, room, ME)).toMatchObject({
      text: 'waves',
      isEmote: true
    })
  })

  it('marks the call notice in the message and in the preview', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        eventWith({
          msgtype: 'm.text',
          body: 'Meeting started at 05:07 PM',
          'app.twake.chat.call_thread': {}
        })
      ],
      { addToState: false }
    )

    expect(readMessages(room, ME)[0]).toMatchObject({ isCallThreadRoot: true })
    const event = findLastMessage(room)
    expect(event && readRoomPreview(event, room, ME)).toMatchObject({
      isCallThreadRoot: true
    })
  })

  it('keeps the formatted caption of a file, so that a mention is a link', async () => {
    const room = makeRoom()
    const html = '<a href="https://matrix.to/#/@bob:localhost">bob</a> look'
    await room.addLiveEvents(
      [
        eventWith({
          msgtype: 'm.image',
          body: 'bob look',
          filename: 'a.png',
          format: 'org.matrix.custom.html',
          formatted_body: html,
          url: 'mxc://twake.app/a',
          info: { mimetype: 'image/png' }
        })
      ],
      { addToState: false }
    )

    expect(readMessages(room, ME)[0]).toMatchObject({ text: 'bob look', html })
  })
})

describe('readRoomPreview', () => {
  const previewOf = (room: Room): RoomPreview | null => {
    const event = findLastMessage(room)
    return event ? readRoomPreview(event, room, ME) : null
  }

  it('gives the picture of the sender of the last message', async () => {
    const room = makeRoom()
    setPierre(room, '$join', {
      displayname: 'Pierre',
      avatar_url: 'mxc://twake.app/pierre-photo'
    })
    await room.addLiveEvents([makeEvent('$1', PIERRE, 'hi')], {
      addToState: false
    })

    expect(previewOf(room)).toMatchObject({
      senderAvatarUrl: 'mxc://twake.app/pierre-photo'
    })
  })

  it('gives none when the sender has no picture', async () => {
    const room = makeRoom()
    setPierre(room, '$join', { displayname: 'Pierre' })
    await room.addLiveEvents([makeEvent('$1', PIERRE, 'hi')], {
      addToState: false
    })

    expect(previewOf(room)?.senderAvatarUrl ?? null).toBeNull()
  })

  it('skips the messages of an ignored person', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        makeEvent('$a', ME, 'mine', undefined, 1),
        makeEvent('$b', PIERRE, 'hi', undefined, 2)
      ],
      { addToState: false }
    )

    expect(findLastMessage(room, id => id === PIERRE)?.getId()).toBe('$a')
  })

  it('gives the last message of the main timeline, not a thread reply', async () => {
    const room = makeRoom()
    const root = makeEvent('$root', PIERRE, 'lunch\n\nat noon?', undefined, 1)
    await room.addLiveEvents([root], { addToState: false })
    room
      .createThread('$root', root, [], false)
      .addEvents([makeEvent('$r1', ME, 'yes', '$root', 5)], false)

    expect(previewOf(room)).toEqual({
      kind: 'text',
      text: 'lunch\nat noon?',
      senderId: PIERRE,
      senderName: PIERRE,
      isOwn: false,
      sentAt: 1,
      tick: null
    })
  })

  it('ticks a message of the user once sent, twice once someone read it', async () => {
    const room = makeRoom()
    await room.addLiveEvents([makeEvent('$1', ME, 'hi')], {
      addToState: false
    })

    expect(previewOf(room)?.tick).toBe('sent')

    jest
      .spyOn(room, 'getJoinedMembers')
      .mockReturnValue([ME, PIERRE].map(userId => ({ userId }) as RoomMember))
    room.addReceipt(
      new MatrixEvent({
        type: EventType.Receipt,
        room_id: ROOM_ID,
        content: { $1: { 'm.read': { [PIERRE]: { ts: 2 } } } }
      })
    )

    expect(previewOf(room)?.tick).toBe('read')
  })

  // Clément, 2026-12-02: the name of the file in place of the word « File »
  const previewOfFile = async (
    content: Record<string, unknown>
  ): Promise<RoomPreview | null> => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        new MatrixEvent({
          event_id: '$file',
          room_id: ROOM_ID,
          sender: PIERRE,
          type: EventType.RoomMessage,
          origin_server_ts: 1,
          content: { msgtype: 'm.file', url: 'mxc://twake.app/f', ...content }
        })
      ],
      { addToState: false }
    )
    return previewOf(room)
  }

  it.each([
    ['in its body', { body: 'report.pdf' }],
    ['beside an equal body', { body: 'report.pdf', filename: 'report.pdf' }],
    ['beside an empty body (Flutter)', { body: '', filename: 'report.pdf' }]
  ])('gives the name of a file without a caption, %s', async (_, content) => {
    expect(await previewOfFile(content)).toMatchObject({
      kind: 'file',
      text: 'report.pdf',
      isFileName: true
    })
  })

  it('gives the caption of a file before its name', async () => {
    const preview = await previewOfFile({
      body: 'For **Monday**',
      filename: 'report.pdf'
    })

    expect(preview).toMatchObject({ kind: 'file', text: 'For **Monday**' })
    expect(preview).not.toHaveProperty('isFileName')
  })

  it.each([
    ['blank', { body: '  ', filename: '  ' }],
    ['absent', { body: '' }]
  ])('gives no text for a file whose name is %s', async (_, content) => {
    const preview = await previewOfFile(content)

    expect(preview).toMatchObject({ kind: 'file', text: '' })
    expect(preview).not.toHaveProperty('isFileName')
  })

  it.each([
    [
      'image',
      { msgtype: 'm.image', body: 'a.png', info: { mimetype: 'image/png' } }
    ],
    [
      'video',
      { msgtype: 'm.video', body: 'a.mp4', info: { mimetype: 'video/mp4' } }
    ],
    [
      'audio',
      { msgtype: 'm.audio', body: 'a.mp3', info: { mimetype: 'audio/mpeg' } }
    ],
    [
      'voice',
      {
        msgtype: 'm.audio',
        body: 'a.ogg',
        info: { mimetype: 'audio/ogg' },
        'org.matrix.msc3245.voice': {}
      }
    ]
  ])('never gives the name of a message of kind %s', async (kind, content) => {
    const preview = await previewOfFile(content)

    expect(preview).toMatchObject({ kind, text: '' })
    expect(preview).not.toHaveProperty('isFileName')
  })

  it('names a file, a message deleted, or one not decrypted, never its body', async () => {
    const room = makeRoom()
    const image = new MatrixEvent({
      event_id: '$img',
      room_id: ROOM_ID,
      sender: PIERRE,
      type: EventType.RoomMessage,
      origin_server_ts: 1,
      content: {
        msgtype: 'm.image',
        body: 'cat.png',
        info: { mimetype: 'image/png' },
        url: 'mxc://twake.app/cat'
      }
    })
    await room.addLiveEvents([image], { addToState: false })

    expect(previewOf(room)).toMatchObject({ kind: 'image', text: '' })

    await room.addLiveEvents(
      [
        new MatrixEvent({
          event_id: '$enc',
          room_id: ROOM_ID,
          sender: PIERRE,
          type: EventType.RoomMessageEncrypted,
          origin_server_ts: 2,
          content: {
            algorithm: 'm.megolm.v1.aes-sha2',
            ciphertext: 'secret',
            body: '** Unable to decrypt **'
          }
        })
      ],
      { addToState: false }
    )

    expect(previewOf(room)).toMatchObject({ kind: 'encrypted', text: '' })

    await room.addLiveEvents(
      [
        new MatrixEvent({
          event_id: '$gone',
          room_id: ROOM_ID,
          sender: PIERRE,
          type: EventType.RoomMessage,
          origin_server_ts: 3,
          content: {},
          unsigned: {
            redacted_because: {
              event_id: '$redaction',
              type: EventType.RoomRedaction,
              sender: PIERRE,
              origin_server_ts: 4,
              content: {}
            }
          } as never
        })
      ],
      { addToState: false }
    )

    expect(previewOf(room)).toMatchObject({ kind: 'deleted', text: '' })
  })

  it('has nothing to show in a room without message', () => {
    expect(previewOf(makeRoom())).toBe(null)
  })
})

describe('readMessages, a missed call', () => {
  const ring = (eventId: string, ts: number): MatrixEvent =>
    new MatrixEvent({
      event_id: eventId,
      room_id: ROOM_ID,
      sender: PIERRE,
      type: EventType.RTCNotification,
      origin_server_ts: ts,
      content: {
        notification_type: 'ring',
        sender_ts: ts,
        lifetime: 90_000,
        'm.mentions': { room: true }
      }
    })

  it('shows a call without answer as a line, a ring that lasts as nothing', async () => {
    const now = Date.now()
    const room = makeRoom()
    await room.addLiveEvents([ring('$missed', 1), ring('$ringing', now)], {
      addToState: false
    })
    await room.addLiveEvents(
      [
        new MatrixEvent({
          event_id: '$in',
          room_id: ROOM_ID,
          sender: PIERRE,
          type: EventType.GroupCallMemberPrefix,
          state_key: `_${PIERRE}_D`,
          origin_server_ts: now,
          content: {
            application: 'm.call',
            call_id: '',
            device_id: 'D',
            created_ts: now,
            expires: 3_600_000
          }
        })
      ],
      { addToState: true }
    )

    expect(
      readMessages(room, ME).map(({ id, notice }) => ({ id, notice }))
    ).toEqual([{ id: '$missed', notice: 'missedCall' }])
  })
})

describe('readMessages, a location', () => {
  const locationEvent = (
    id: string,
    content: Record<string, unknown>
  ): MatrixEvent =>
    new MatrixEvent({
      event_id: id,
      room_id: ROOM_ID,
      sender: PIERRE,
      type: EventType.RoomMessage,
      origin_server_ts: 1,
      content: { msgtype: 'm.location', body: 'Eiffel Tower', ...content }
    })

  it('reads the place of geo_uri or of its MSC3488 form, and keeps the body', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        locationEvent('$a', { geo_uri: 'geo:48.8584,2.2945' }),
        locationEvent('$b', {
          'org.matrix.msc3488.location': { uri: 'geo:1,2;u=3' }
        }),
        locationEvent('$c', { geo_uri: 'geo:nowhere' })
      ],
      { addToState: false }
    )

    const [a, b, c] = readMessages(room, ME)

    expect(a).toMatchObject({
      text: 'Eiffel Tower',
      location: { lat: 48.8584, lon: 2.2945 }
    })
    expect(b?.location).toEqual({ lat: 1, lon: 2 })
    expect(c?.location).toBeUndefined()
    expect(c?.text).toBe('Eiffel Tower')
  })
})

describe('readRoomInfo', () => {
  it('reads the room that replaces an upgraded one', () => {
    const room = makeRoom()
    const tombstone = (content: Record<string, unknown>): MatrixEvent =>
      new MatrixEvent({
        type: 'm.room.tombstone',
        state_key: '',
        sender: ME,
        event_id: '$tomb',
        room_id: ROOM_ID,
        content
      })
    const state = room.getLiveTimeline().getState(EventTimeline.FORWARDS)

    expect(readRoomInfo(room, 'all').replacedBy).toBe(null)

    state?.setStateEvents([
      tombstone({ body: 'upgraded', replacement_room: '!new:twake.app' })
    ])
    expect(readRoomInfo(room, 'all').replacedBy).toBe('!new:twake.app')

    state?.setStateEvents([tombstone({ replacement_room: 'garbage' })])
    expect(readRoomInfo(room, 'all').replacedBy).toBe(null)
  })

  it('reads the room an upgraded one continues (#462)', () => {
    const room = makeRoom()
    const create = (content: Record<string, unknown>): MatrixEvent =>
      new MatrixEvent({
        type: 'm.room.create',
        state_key: '',
        sender: ME,
        event_id: '$create',
        room_id: ROOM_ID,
        content
      })
    const state = room.getLiveTimeline().getState(EventTimeline.FORWARDS)

    state?.setStateEvents([create({ room_version: '10' })])
    expect(readRoomInfo(room, 'all').predecessor).toBe(null)

    state?.setStateEvents([
      create({
        room_version: '10',
        predecessor: { room_id: '!old:twake.app', event_id: '$tomb' }
      })
    ])
    expect(readRoomInfo(room, 'all').predecessor).toBe('!old:twake.app')

    state?.setStateEvents([create({ predecessor: { room_id: 'garbage' } })])
    expect(readRoomInfo(room, 'all').predecessor).toBe(null)
  })

  it('shows the picture of the other person in a room without a name or picture', () => {
    const room = makeRoom()
    const state = (
      type: string,
      stateKey: string,
      content: object
    ): MatrixEvent =>
      new MatrixEvent({
        type,
        state_key: stateKey,
        sender: stateKey || ME,
        event_id: `$${type}${stateKey}`,
        room_id: ROOM_ID,
        content
      })
    const live = room.getLiveTimeline().getState(EventTimeline.FORWARDS)
    live?.setStateEvents([
      state('m.room.member', ME, { membership: 'join' }),
      state('m.room.member', PIERRE, {
        membership: 'join',
        avatar_url: 'mxc://twake.app/pierre'
      })
    ])

    expect(readRoomInfo(room, 'all').avatarUrl).toBe('mxc://twake.app/pierre')

    // A named room is not a person
    live?.setStateEvents([state('m.room.name', '', { name: 'Feedback' })])
    expect(readRoomInfo(room, 'all').avatarUrl).toBe(null)

    live?.setStateEvents([
      state('m.room.avatar', '', { url: 'mxc://twake.app/room' })
    ])
    expect(readRoomInfo(room, 'all').avatarUrl).toBe('mxc://twake.app/room')
  })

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

    expect(readRoomInfo(room, 'all')).toMatchObject({
      roomId: ROOM_ID,
      name: 'B2B Admin Panel',
      description: 'People staying in Paris',
      shareAlias: '#stayinparis:matrix.org',
      memberCount: 0
    })
  })

  it('gives no link to share for the alias of the bridge of Twake Space', () => {
    const room = makeRoom()
    jest
      .spyOn(room, 'getCanonicalAlias')
      .mockReturnValue('#twake-space-0f3a-general:twake.app')

    expect(readRoomInfo(room, 'all').shareAlias).toBe(null)
  })

  // Every room but a direct one has a link to share: without an alias, its
  // id names no server (room version 12), the link joins through the own one
  it('shares a room through the own server', () => {
    expect(readRoomInfo(makeRoom(), 'all').shareVia).toEqual(['twake.app'])
  })

  it.each([
    ['invite', true],
    ['public', undefined],
    ['knock', undefined]
  ])(
    'with the join rule %s, says the room is invite only: %s',
    (rule, said) => {
      const room = makeRoom()
      room
        .getLiveTimeline()
        .getState(EventTimeline.FORWARDS)
        ?.setStateEvents([
          new MatrixEvent({
            type: 'm.room.join_rules',
            state_key: '',
            sender: ME,
            event_id: '$rule',
            room_id: ROOM_ID,
            content: { join_rule: rule }
          })
        ])

      expect(readRoomInfo(room, 'all').isInviteOnly).toBe(said)
    }
  )

  it('does not count the bridge of Twake Space among the members', () => {
    const room = makeSpaceRoom('@matrixadmin:twake.app', [ME])
    jest.spyOn(room, 'getJoinedMemberCount').mockReturnValue(2)

    expect(readRoomInfo(room, 'all').memberCount).toBe(1)
  })

  it('counts every member of a room without the bridge', () => {
    const room = makeRoom()
    jest.spyOn(room, 'getJoinedMemberCount').mockReturnValue(2)

    expect(readRoomInfo(room, 'all').memberCount).toBe(2)
  })

  describe('whether the room has pins', () => {
    const withPins = (content?: unknown): Room => {
      const room = makeRoom()
      if (content !== undefined) {
        room
          .getLiveTimeline()
          .getState(EventTimeline.FORWARDS)
          ?.setStateEvents([
            new MatrixEvent({
              type: 'm.room.pinned_events',
              state_key: '',
              sender: ME,
              event_id: '$pins',
              room_id: ROOM_ID,
              content: content as Record<string, unknown>
            })
          ])
      }
      return room
    }

    it('says so when the pinned events list one id', () => {
      const room = withPins({ pinned: ['$one'] })

      expect(readRoomInfo(room, 'all').hasPins).toBe(true)
    })

    it.each([
      ['has no pinned events state', undefined],
      ['lists none', { pinned: [] }],
      ['is malformed', { pinned: 'not-a-list' }],
      ['holds no id as a string', { pinned: [42, null] }]
    ])('says nothing when the state %s', (_name, content) => {
      expect(readRoomInfo(withPins(content), 'all').hasPins).toBeUndefined()
    })
  })

  it('has no description nor alias when the room sets none', () => {
    const info = readRoomInfo(makeRoom(), 'all')

    expect(info.description).toBe(null)
    expect(info.shareAlias).toBe(null)
  })
})

describe('toForwardedContent', () => {
  it('keeps the text or the file, and drops the reply, the edit and the mentions', () => {
    const forwarded = toForwardedContent({
      msgtype: 'm.text',
      body: '> <@a:t> question\n\nanswer',
      formatted_body: '<mx-reply>q</mx-reply>answer',
      format: 'org.matrix.custom.html',
      'm.relates_to': { 'm.in_reply_to': { event_id: '$q' } },
      'm.mentions': { user_ids: ['@a:t'] }
    })

    expect(forwarded).toEqual({
      msgtype: 'm.text',
      body: 'answer',
      formatted_body: 'answer',
      format: 'org.matrix.custom.html',
      'm.mentions': {},
      'app.twake.chat.forwarded': {}
    })
  })

  it('drops the marks of our own and the command of a bot', () => {
    expect(
      toForwardedContent({
        msgtype: 'm.text',
        body: 'Call',
        'app.twake.chat.call_thread': {},
        'app.twake.assistant.question': { id: 'q1' },
        'org.matrix.msc4332.command': { command: 'reset' }
      })
    ).toEqual({
      msgtype: 'm.text',
      body: 'Call',
      'm.mentions': {},
      'app.twake.chat.forwarded': {}
    })
  })

  it('marks the copy as forwarded, without saying where it comes from', () => {
    expect(
      toForwardedContent({ msgtype: 'm.text', body: 'news' })
    ).toHaveProperty(['app.twake.chat.forwarded'], {})
  })

  // MSC2723 names: they hold the room and the sender of the original
  it.each(['m.forwarded', 'com.famedly.app.forwarded'])(
    'never passes on the origin another client wrote in « %s »',
    key => {
      const forwarded = toForwardedContent({
        msgtype: 'm.text',
        body: 'news',
        [key]: {
          event_id: '$origin',
          room_id: '!secret:twake.app',
          sender: '@pierre:twake.app',
          origin_server_ts: 1
        }
      })

      expect(forwarded).toEqual({
        msgtype: 'm.text',
        body: 'news',
        'm.mentions': {},
        'app.twake.chat.forwarded': {}
      })
      expect(JSON.stringify(forwarded)).not.toContain('!secret:twake.app')
    }
  )

  it('forwards a forwarded message with an empty mark, whatever the first one held', () => {
    expect(
      toForwardedContent({
        msgtype: 'm.text',
        body: 'news',
        'app.twake.chat.forwarded': { room_id: '!secret:twake.app' }
      })
    ).toEqual({
      msgtype: 'm.text',
      body: 'news',
      'm.mentions': {},
      'app.twake.chat.forwarded': {}
    })
  })

  it('keeps the key of an encrypted file', () => {
    const file = { url: 'mxc://t/f', key: { k: 'secret' } }

    expect(
      toForwardedContent({ msgtype: 'm.file', body: 'a.pdf', file })
    ).toMatchObject({ file })
  })
})

describe('readPinnedIds', () => {
  it('reads the ids of the pinned events, ignoring anything else', () => {
    expect(readPinnedIds({ pinned: ['$1', 2, '$3'] })).toEqual(['$1', '$3'])
    expect(readPinnedIds(undefined)).toEqual([])
  })
})

describe('readVersionText', () => {
  it('reads the body of a version without its reply quote', () => {
    expect(readVersionText({ body: '> <@a:t> q\n\nfixed' })).toBe('fixed')
    expect(readVersionText(null)).toBe('')
  })

  it('opens a thread on a message without replies: its root alone', async () => {
    const room = makeRoom()
    await room.addLiveEvents([makeEvent('$lone', PIERRE, 'start here')], {
      addToState: false
    })

    expect(
      readThreadMessages(room, '$lone', ME)?.map(message => message.text)
    ).toEqual(['start here'])
    expect(readThreadMessages(room, '$unknown', ME)).toBeNull()
  })
})

describe('findLastReactionToMe', () => {
  const reaction = (
    eventId: string,
    sender: string,
    targetId: string,
    ts: number
  ): MatrixEvent =>
    new MatrixEvent({
      event_id: eventId,
      room_id: ROOM_ID,
      sender,
      type: EventType.Reaction,
      origin_server_ts: ts,
      content: {
        'm.relates_to': {
          rel_type: 'm.annotation',
          event_id: targetId,
          key: '👍'
        }
      }
    })

  it('gives a reaction of someone else to a message of the user, after the last message', async () => {
    const room = makeRoom()
    const mine = makeEvent('$mine', ME, 'hi', undefined, 1)
    await room.addLiveEvents([mine, reaction('$r', PIERRE, '$mine', 2)], {
      addToState: false
    })

    expect(findLastReactionToMe(room, ME, findLastMessage(room))).toEqual({
      key: '👍',
      senderId: PIERRE,
      senderName: PIERRE,
      sentAt: 2
    })
  })

  it('gives none once a message came after it, nor for a reaction to someone else', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        makeEvent('$mine', ME, 'hi', undefined, 1),
        makeEvent('$his', PIERRE, 'yo', undefined, 2),
        reaction('$r1', '@paul:twake.app', '$his', 3)
      ],
      { addToState: false }
    )
    expect(findLastReactionToMe(room, ME, findLastMessage(room))).toBeNull()

    await room.addLiveEvents([reaction('$r2', PIERRE, '$mine', 4)], {
      addToState: false
    })
    await room.addLiveEvents(
      [makeEvent('$next', PIERRE, 'and?', undefined, 5)],
      {
        addToState: false
      }
    )
    expect(findLastReactionToMe(room, ME, findLastMessage(room))).toBeNull()
  })
})

// Emil skills audit (break-ui, report E #14), asked by Clément, 2026-11-09:
// a name that holds U+202E reads « Alice‮txt.exe » and turns around the text
// after it; every place that shows a name gets it without these characters,
// as the authors of the timeline already do (D632).
describe('a name that would turn the text around it', () => {
  const REVERSING = 'Alice‮txt.exe'
  /** The name read in order; the SDK may add the Matrix id after it. */
  const expectClean = (name: string | null | undefined): void => {
    expect(name).toContain('Alicetxt.exe')
    expect(name).not.toContain('\u202E')
  }

  it('is shown without its reversing character as the author of a quoted message', async () => {
    const room = makeRoom()
    setPierre(room, '$join', { displayname: REVERSING })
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
            body: 'yes',
            'm.relates_to': { 'm.in_reply_to': { event_id: '$q' } }
          }
        })
      ],
      { addToState: false }
    )

    expectClean(readMessages(room, ME)[1]?.replyTo?.senderName)
  })

  it('is shown without its reversing character as who reacted last to a message of the user', async () => {
    const room = makeRoom()
    setPierre(room, '$join', { displayname: REVERSING })
    await room.addLiveEvents(
      [
        makeEvent('$mine', ME, 'hi', undefined, 1),
        new MatrixEvent({
          event_id: '$r',
          room_id: ROOM_ID,
          sender: PIERRE,
          type: EventType.Reaction,
          origin_server_ts: 2,
          content: {
            'm.relates_to': {
              rel_type: 'm.annotation',
              event_id: '$mine',
              key: '👍'
            }
          }
        })
      ],
      { addToState: false }
    )

    expectClean(
      findLastReactionToMe(room, ME, findLastMessage(room))?.senderName
    )
  })
})
