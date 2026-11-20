import { readThreadSummaries } from './readThreadSummaries'
import { makeEvent, makeRoom, ME } from './testing'

// « Follow every thread » of a room (Clément, 2026-11-20): every thread of the
// room is listed as followed in Activity › Replies (read from these
// summaries), even one the user never wrote in; a choice on the thread still
// wins (D60). The last argument says the room follows every thread.

const ALICE = '@alice:twake.app'

const roomWithAliensThread = (): ReturnType<typeof makeRoom> => {
  const room = makeRoom()
  const thread = room.createThread(
    '$root',
    makeEvent('$root', ALICE, 'question'),
    [],
    false
  )
  thread.addEvents([makeEvent('$r1', ALICE, 'more', '$root', 10)], false)
  return room
}

describe('readThreadSummaries in a room that follows every thread', () => {
  it('lists a thread the user never wrote in as followed, with its reply unread', () => {
    const [summary] = readThreadSummaries(
      roomWithAliensThread(),
      ME,
      new Map(),
      true
    )

    expect(summary).toMatchObject({
      threadId: '$root',
      isParticipating: true,
      unread: { unreadCount: 1 }
    })
  })

  it('lists a thread the user unfollowed as not followed', () => {
    const [summary] = readThreadSummaries(
      roomWithAliensThread(),
      ME,
      new Map([['$root', 'unfollow']]),
      true
    )

    expect(summary?.isParticipating).toBe(false)
  })

  it('lists it as not followed when the room says nothing of it, as before', () => {
    expect(
      readThreadSummaries(roomWithAliensThread(), ME, new Map())[0]
        ?.isParticipating
    ).toBe(false)
  })

  it('lists it as not followed when the room does not follow every thread, as before', () => {
    const [summary] = readThreadSummaries(
      roomWithAliensThread(),
      ME,
      new Map(),
      false
    )

    expect(summary?.isParticipating).toBe(false)
  })
})
