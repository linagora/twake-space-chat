import { KnownMembership } from 'matrix-js-sdk'

import { readActivity } from './readActivity'
import { makeEvent, makeRoom, ROOM_ID } from './testing'

// « Follow every thread » of a room (Clément, 2026-11-20): Activity › Replies
// lists the threads of that room as followed, even one the user never wrote
// in. A room that says nothing of it lists them as before.

const ALICE = '@alice:twake.app'

const activityOf = (
  followsAllThreads?: (roomId: string) => boolean
): ReturnType<typeof readActivity> => {
  const room = makeRoom()
  room
    .createThread('$root', makeEvent('$root', ALICE, 'question'), [], false)
    .addEvents([makeEvent('$r1', ALICE, 'more', '$root', 10)], false)
  jest.spyOn(room, 'getMyMembership').mockReturnValue(KnownMembership.Join)
  const client = room.client
  jest.spyOn(client, 'getRooms').mockReturnValue([room])
  return followsAllThreads
    ? readActivity(client, () => new Map(), followsAllThreads)
    : readActivity(client, () => new Map())
}

describe('readActivity, the threads of a room that follows every thread', () => {
  it('lists a thread the user never wrote in as followed', () => {
    const { threads } = activityOf(roomId => roomId === ROOM_ID)

    expect(threads).toHaveLength(1)
    expect(threads[0]?.roomId).toBe(ROOM_ID)
    expect(threads[0]?.thread).toMatchObject({
      threadId: '$root',
      isParticipating: true
    })
  })

  it('lists it as not followed when the room says nothing of it, as before', () => {
    const { threads } = activityOf()

    expect(threads[0]?.thread.isParticipating).toBe(false)
  })
})
