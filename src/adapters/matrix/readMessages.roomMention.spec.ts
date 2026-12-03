// Clément, 2026-12-02: a message without `m.mentions` (an older client) whose
// body has an « @room » the push rules see is `mentionsRoom` too; the same
// boundaries as the pill of the bubble. With `m.mentions`, it alone decides.
import { EventType, MatrixEvent } from 'matrix-js-sdk'

import { readMessages } from './readMessages'
import { makeRoom, ME, ROOM_ID } from './testing'

const PIERRE = '@pierre:twake.app'

async function mentionsRoomOf(
  body: string,
  extra: object = {}
): Promise<boolean | undefined> {
  const room = makeRoom()
  await room.addLiveEvents(
    [
      new MatrixEvent({
        event_id: '$1',
        room_id: ROOM_ID,
        sender: PIERRE,
        type: EventType.RoomMessage,
        origin_server_ts: 1,
        content: { msgtype: 'm.text', body, ...extra }
      })
    ],
    { addToState: false }
  )
  return readMessages(room, ME)[0]?.mentionsRoom
}

describe('readMessages, a message without `m.mentions` that says « @room »', () => {
  it.each([
    ['alone', '@room'],
    ['after a space', 'hi @room'],
    ['between brackets', 'hi (@room)'],
    ['after an emoji', 'hi 🎉@room'],
    ['after a colon', '**hey**:@room'],
    ['after a comma', 'hi,@room'],
    ['before a full stop', 'ping @room.'],
    ['in capitals', 'hi @Room']
  ])('names everyone, %s', async (_where, body) => {
    expect(await mentionsRoomOf(body)).toBe(true)
  })

  it.each([
    ['an address', 'write to foo@room.com'],
    ['the start of a word', 'my @roommate'],
    ['the end of a word', 'foo@room'],
    ['digits before it', '42@room'],
    ['no @room at all', 'hello room']
  ])('names nobody inside %s', async (_where, body) => {
    expect(await mentionsRoomOf(body)).toBeUndefined()
  })
})

describe('readMessages, a message with `m.mentions`', () => {
  it('names everyone when `room` is true, whatever the body', async () => {
    expect(await mentionsRoomOf('hi', { 'm.mentions': { room: true } })).toBe(
      true
    )
  })

  it('does not read the body when `m.mentions` is there', async () => {
    expect(
      await mentionsRoomOf('hi @room', { 'm.mentions': { user_ids: [] } })
    ).toBeUndefined()
  })
})
