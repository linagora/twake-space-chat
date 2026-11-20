import { type MatrixClient } from 'matrix-js-sdk'

import { MatrixAccountPrefs } from './MatrixAccountPrefs'

// « Follow every thread » of a room (Clément, 2026-11-20), kept in the global
// account data `app.twake.chat.room_notification_prefs`. The menu of a thread
// offers « Unfollow the thread » only to a followed thread: in such a room a
// thread the user never wrote in reads as followed, so that the user can
// unfollow it, and that choice wins (D60).

const ROOM = '!room:twake.app'

const prefsWith = (accountData: Record<string, unknown>): MatrixAccountPrefs =>
  new MatrixAccountPrefs(
    // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
    {
      getUserId: () => '@me:twake.app',
      getRoom: () => null,
      getAccountData: (type: string) =>
        type in accountData
          ? { getContent: () => accountData[type] }
          : undefined
    } as unknown as MatrixClient,
    () => undefined
  )

const followsAll = {
  'app.twake.chat.room_notification_prefs': {
    rooms: { [ROOM]: { follow_all_threads: true } }
  }
}

describe('the follow of a thread in a room that follows every thread', () => {
  it('reads a thread the user never wrote in as followed', async () => {
    expect(
      await prefsWith(followsAll).fetchThreadFollow(ROOM, '$root')
    ).toEqual({ isFollowing: true, isMuted: false })
  })

  it('reads a thread the user unfollowed as not followed', async () => {
    const prefs = prefsWith({
      ...followsAll,
      'app.twake.chat.thread_prefs': {
        threads: [{ roomId: ROOM, threadId: '$root', pref: 'unfollow' }]
      }
    })

    expect(await prefs.fetchThreadFollow(ROOM, '$root')).toEqual({
      isFollowing: false,
      isMuted: false
    })
  })

  it('reads a thread as not followed when no setting was ever saved', async () => {
    expect(await prefsWith({}).fetchThreadFollow(ROOM, '$root')).toEqual({
      isFollowing: false,
      isMuted: false
    })
  })

  it('reads a thread of another room as not followed, as before', async () => {
    expect(
      await prefsWith(followsAll).fetchThreadFollow('!other:twake.app', '$root')
    ).toEqual({ isFollowing: false, isMuted: false })
  })
})
