import {
  readRoomNotificationPrefs,
  withRoomNotificationPrefs
} from './roomNotificationPrefs'

// « Advanced settings » of a room (Clément, 2026-11-20): two switches kept in
// the global account data `app.twake.chat.room_notification_prefs`,
// `{ rooms: { "<roomId>": { follow_all_threads?: true, badge_every_message?: true } } }`.
// Another client may have written anything there: it reads as off.

const ROOM = '!room:twake.app'
const OTHER = '!other:twake.app'
const OFF = { followAllThreads: false, badgeEveryMessage: false }

describe('reading the advanced settings of a room', () => {
  it('reads both switches of the room', () => {
    const content = {
      rooms: { [ROOM]: { follow_all_threads: true, badge_every_message: true } }
    }

    expect(readRoomNotificationPrefs(content, ROOM)).toEqual({
      followAllThreads: true,
      badgeEveryMessage: true
    })
  })

  it('reads one switch on and the other off', () => {
    const content = { rooms: { [ROOM]: { badge_every_message: true } } }

    expect(readRoomNotificationPrefs(content, ROOM)).toEqual({
      followAllThreads: false,
      badgeEveryMessage: true
    })
  })

  it('reads a room that is not in the map as both off', () => {
    const content = { rooms: { [OTHER]: { follow_all_threads: true } } }

    expect(readRoomNotificationPrefs(content, ROOM)).toEqual(OFF)
  })

  it('reads no account data at all as both off', () => {
    expect(readRoomNotificationPrefs(undefined, ROOM)).toEqual(OFF)
    expect(readRoomNotificationPrefs(null, ROOM)).toEqual(OFF)
    expect(readRoomNotificationPrefs({}, ROOM)).toEqual(OFF)
  })

  it('reads whatever another client wrote that is not the format as off', () => {
    for (const content of [
      'follow',
      42,
      [ROOM],
      { rooms: 'all' },
      { rooms: [ROOM] },
      { rooms: null },
      { rooms: { [ROOM]: 'yes' } },
      { rooms: { [ROOM]: null } },
      { rooms: { [ROOM]: [true, true] } }
    ]) {
      expect(readRoomNotificationPrefs(content, ROOM)).toEqual(OFF)
    }
  })

  it('takes a switch as on only when it is exactly true', () => {
    const content = {
      rooms: { [ROOM]: { follow_all_threads: 'true', badge_every_message: 1 } }
    }

    expect(readRoomNotificationPrefs(content, ROOM)).toEqual(OFF)
  })
})

describe('writing the advanced settings of a room', () => {
  it('writes the switches that are on, under their names', () => {
    expect(
      withRoomNotificationPrefs(undefined, ROOM, {
        followAllThreads: true,
        badgeEveryMessage: true
      })
    ).toEqual({
      rooms: { [ROOM]: { follow_all_threads: true, badge_every_message: true } }
    })
  })

  it('writes only the switch that is on, never a false', () => {
    expect(
      withRoomNotificationPrefs(undefined, ROOM, {
        followAllThreads: true,
        badgeEveryMessage: false
      })
    ).toEqual({ rooms: { [ROOM]: { follow_all_threads: true } } })
  })

  it('removes the room from the map when both switches are off', () => {
    const content = {
      rooms: {
        [ROOM]: { follow_all_threads: true },
        [OTHER]: { badge_every_message: true }
      }
    }

    expect(withRoomNotificationPrefs(content, ROOM, OFF)).toEqual({
      rooms: { [OTHER]: { badge_every_message: true } }
    })
  })

  it('keeps the settings of the other rooms', () => {
    const content = {
      rooms: {
        [OTHER]: { follow_all_threads: true, badge_every_message: true }
      }
    }

    expect(
      withRoomNotificationPrefs(content, ROOM, {
        followAllThreads: false,
        badgeEveryMessage: true
      })
    ).toEqual({
      rooms: {
        [OTHER]: { follow_all_threads: true, badge_every_message: true },
        [ROOM]: { badge_every_message: true }
      }
    })
  })

  it('writes a well-formed map over what another client wrote out of format', () => {
    for (const content of ['junk', [ROOM], { rooms: [ROOM] }, { rooms: 3 }]) {
      expect(
        withRoomNotificationPrefs(content, ROOM, {
          followAllThreads: true,
          badgeEveryMessage: false
        })
      ).toEqual({ rooms: { [ROOM]: { follow_all_threads: true } } })
    }
  })

  it('reads back what it wrote', () => {
    const prefs = { followAllThreads: false, badgeEveryMessage: true }

    expect(
      readRoomNotificationPrefs(
        withRoomNotificationPrefs(undefined, ROOM, prefs),
        ROOM
      )
    ).toEqual(prefs)
  })
})

// A later version adds other keys to the entry of a room (`desktop`,
// `mobile`): a tab left open on this version must not erase them
describe('writing the advanced settings of a room, beside keys of a later version', () => {
  it('keeps the other keys of the room when a switch goes off', () => {
    const content = {
      rooms: { [ROOM]: { desktop: false, follow_all_threads: true } }
    }

    expect(withRoomNotificationPrefs(content, ROOM, OFF)).toEqual({
      rooms: { [ROOM]: { desktop: false } }
    })
  })

  it('keeps the other keys of the room when a switch goes on', () => {
    const content = { rooms: { [ROOM]: { desktop: false, mobile: false } } }

    expect(
      withRoomNotificationPrefs(content, ROOM, {
        followAllThreads: false,
        badgeEveryMessage: true
      })
    ).toEqual({
      rooms: {
        [ROOM]: { desktop: false, mobile: false, badge_every_message: true }
      }
    })
  })

  it('keeps the room while it has other keys, both switches off', () => {
    const content = {
      rooms: {
        [ROOM]: {
          mobile: false,
          follow_all_threads: true,
          badge_every_message: true
        }
      }
    }

    expect(withRoomNotificationPrefs(content, ROOM, OFF)).toEqual({
      rooms: { [ROOM]: { mobile: false } }
    })
  })

  it('still removes a room left with no key at all', () => {
    const content = { rooms: { [ROOM]: { follow_all_threads: true } } }

    expect(withRoomNotificationPrefs(content, ROOM, OFF)).toEqual({ rooms: {} })
  })
})
