// Clément, 2026-11-19: a forwarded message arrived as if the forwarder had
// written it. Every reader is told it is a forward: by the mark the app
// writes (`app.twake.chat.forwarded`) and by the two names of MSC2723 other
// clients write (`m.forwarded`, `com.famedly.app.forwarded`).
import { EventType, MatrixEvent } from 'matrix-js-sdk'

import { type Message } from '@/domain/message'

import { readMessages, readThreadMessages } from './readMessages'
import { makeEvent, makeRoom, ME, ROOM_ID } from './testing'

const PIERRE = '@pierre:twake.app'
const KEYS = [
  'app.twake.chat.forwarded',
  'm.forwarded',
  'com.famedly.app.forwarded'
] as const

const aMessageEvent = (
  eventId: string,
  content: Record<string, unknown>,
  extra: { type?: string; unsigned?: Record<string, unknown> } = {}
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM_ID,
    sender: PIERRE,
    type: extra.type ?? EventType.RoomMessage,
    origin_server_ts: eventId.length,
    content,
    unsigned: extra.unsigned
  })

/** The messages `ME` reads in a room that holds these events. */
async function read(events: MatrixEvent[]): Promise<readonly Message[]> {
  const room = makeRoom()
  await room.addLiveEvents(events, { addToState: false })
  return readMessages(room, ME)
}

const anEdit = (
  targetId: string,
  newContent: Record<string, unknown>
): MatrixEvent =>
  aMessageEvent(`${targetId}-edit`, {
    msgtype: 'm.text',
    body: '* fixed',
    'm.new_content': { msgtype: 'm.text', body: 'fixed', ...newContent },
    'm.relates_to': { rel_type: 'm.replace', event_id: targetId }
  })

describe('readMessages, a forwarded message', () => {
  it.each(KEYS)('says a message marked « %s » is forwarded', async key => {
    const [message] = await read([
      aMessageEvent('$1', { msgtype: 'm.text', body: 'news', [key]: {} })
    ])

    expect(message?.text).toBe('news')
    expect(message?.isForwarded).toBe(true)
  })

  it('says nothing of a message somebody wrote', async () => {
    const [message] = await read([makeEvent('$1', PIERRE, 'hello')])

    expect(message?.text).toBe('hello')
    expect(message?.isForwarded).toBeUndefined()
  })

  it('says so in the thread opened on a forwarded message too', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        aMessageEvent('$root', {
          msgtype: 'm.text',
          body: 'news',
          'app.twake.chat.forwarded': {}
        })
      ],
      { addToState: false }
    )

    expect(
      readThreadMessages(room, '$root', ME)?.map(message => [
        message.text,
        message.isForwarded
      ])
    ).toEqual([['news', true]])
  })

  it('keeps the mark of a forwarded message its sender then edited', async () => {
    const [message] = await read([
      aMessageEvent('$1', {
        msgtype: 'm.text',
        body: 'nesw',
        'app.twake.chat.forwarded': {}
      }),
      anEdit('$1', {})
    ])

    expect([message?.text, message?.isEdited]).toEqual(['fixed', true])
    expect(message?.isForwarded).toBe(true)
  })

  it('an edit never turns a message somebody wrote into a forwarded one', async () => {
    const [message] = await read([
      aMessageEvent('$1', { msgtype: 'm.text', body: 'nesw' }),
      anEdit('$1', { 'app.twake.chat.forwarded': {} })
    ])

    expect([message?.text, message?.isEdited]).toEqual(['fixed', true])
    expect(message?.isForwarded).toBeUndefined()
  })

  it.each(KEYS)(
    'shows a deleted message as deleted, not as forwarded, even with « %s » left in it',
    async key => {
      const [message] = await read([
        aMessageEvent(
          '$1',
          { [key]: {} },
          {
            unsigned: {
              redacted_because: {
                event_id: '$redaction',
                type: 'm.room.redaction',
                sender: PIERRE,
                content: {},
                origin_server_ts: 2,
                unsigned: {}
              }
            }
          }
        )
      ])

      expect(message?.notice).toBe('deleted')
      expect(message?.isForwarded).toBeUndefined()
    }
  )

  it.each(KEYS)(
    'shows a message it cannot decrypt as unreadable, not as forwarded, even with « %s » beside the ciphertext',
    async key => {
      const [message] = await read([
        aMessageEvent(
          '$1',
          {
            algorithm: 'm.megolm.v1.aes-sha2',
            ciphertext: 'secret',
            [key]: {}
          },
          { type: EventType.RoomMessageEncrypted }
        )
      ])

      expect(message?.undecryptable).toBe('missing_keys')
      expect(message?.isForwarded).toBeUndefined()
    }
  )
})
