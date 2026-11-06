import { EventType, MatrixEvent, type Room } from 'matrix-js-sdk'

import { type MessageVersion } from '@/domain/message'

import { readMessageVersions } from './messageVersions'
import { makeEvent, makeRoom, ME, ROOM_ID } from './testing'

const AUTHOR = '@author:twake.app'

/** A correction of `$m`: the new text, with the fallback « * » body. */
const correction = (
  id: string,
  sender: string,
  text: string,
  ts: number
): MatrixEvent =>
  new MatrixEvent({
    event_id: id,
    room_id: ROOM_ID,
    sender,
    type: EventType.RoomMessage,
    origin_server_ts: ts,
    content: {
      msgtype: 'm.text',
      body: `* ${text}`,
      'm.new_content': { msgtype: 'm.text', body: text },
      'm.relates_to': { rel_type: 'm.replace', event_id: '$m' }
    }
  })

/** A room holding the message `$m`, its server answering these corrections. */
async function roomWith(
  server: readonly MatrixEvent[] | 'unreachable'
): Promise<{ room: Room; message: MatrixEvent }> {
  const room = makeRoom()
  const message = makeEvent('$m', AUTHOR, 'first', undefined, 10)
  await room.addLiveEvents([message], { addToState: false })
  jest
    .spyOn(room.client, 'getRoom')
    .mockImplementation(id => (id === ROOM_ID ? room : null))
  jest
    .spyOn(room.client, 'relations')
    .mockImplementation((roomId, eventId, relationType) => {
      if (server === 'unreachable') return Promise.reject(new Error('offline'))
      const isAsked =
        roomId === ROOM_ID && eventId === '$m' && relationType === 'm.replace'
      return Promise.resolve({ events: isAsked ? [...server] : [] })
    })
  return { room, message }
}

const read = (
  room: Room,
  messageId = '$m'
): Promise<readonly MessageVersion[]> =>
  readMessageVersions(room.client, ROOM_ID, messageId)

describe('the versions of an edited message', () => {
  it('shows the first text then each correction, oldest first', async () => {
    const { room } = await roomWith([
      correction('$e2', AUTHOR, 'third', 30),
      correction('$e1', AUTHOR, 'second', 20)
    ])

    expect(await read(room)).toEqual([
      { text: 'first', sentAt: 10 },
      { text: 'second', sentAt: 20 },
      { text: 'third', sentAt: 30 }
    ])
  })

  it('keeps the first text once the client shows the corrected one', async () => {
    const latest = correction('$e1', AUTHOR, 'second', 20)
    const { room, message } = await roomWith([latest])
    message.makeReplaced(latest)

    expect((await read(room))[0]).toEqual({ text: 'first', sentAt: 10 })
  })

  it('ignores a correction sent by anyone but the author', async () => {
    const { room } = await roomWith([
      correction('$e1', ME, 'not theirs', 20),
      correction('$e2', AUTHOR, 'second', 30)
    ])

    expect((await read(room)).map(version => version.text)).toEqual([
      'first',
      'second'
    ])
  })

  it('shows the first text alone for a message never corrected', async () => {
    const { room } = await roomWith([])

    expect(await read(room)).toEqual([{ text: 'first', sentAt: 10 }])
  })

  it('shows nothing for a message the room does not hold', async () => {
    const { room } = await roomWith([correction('$e1', AUTHOR, 'second', 20)])

    expect(await read(room, '$unknown')).toEqual([])
  })

  it('shows nothing for a room the account is not in', async () => {
    const { room } = await roomWith([])

    expect(
      await readMessageVersions(room.client, '!other:twake.app', '$m')
    ).toEqual([])
  })

  describe('when the server cannot answer', () => {
    it('falls back on the correction the client holds', async () => {
      const { room, message } = await roomWith('unreachable')
      message.makeReplaced(correction('$e1', AUTHOR, 'second', 20))

      expect(await read(room)).toEqual([
        { text: 'first', sentAt: 10 },
        { text: 'second', sentAt: 20 }
      ])
    })

    it('shows the first text alone when the client holds no correction', async () => {
      const { room } = await roomWith('unreachable')

      expect(await read(room)).toEqual([{ text: 'first', sentAt: 10 }])
    })
  })
})
