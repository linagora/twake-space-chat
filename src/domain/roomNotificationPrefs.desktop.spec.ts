import {
  readRoomNotificationPrefs,
  withRoomNotificationPrefs
} from './roomNotificationPrefs'

// « Desktop notifications » of a room (Clément, 2026-11-20, after Slack's
// « Advanced settings »): on by default; off, the web app shows no
// notification and plays no sound for the room. Kept as `desktop: false` in
// the room's entry of `app.twake.chat.room_notification_prefs` (absent = on);
// the other keys of the entry are kept (D767). Turning it back on removes
// `desktop: false`.

const ROOM = '!room:twake.app'
const OTHER = '!other:twake.app'

const prefs = (
  desktop: boolean
): {
  followAllThreads: boolean
  badgeEveryMessage: boolean
  desktop: boolean
} => ({
  followAllThreads: false,
  badgeEveryMessage: false,
  desktop
})

describe('reading « Desktop notifications » of a room', () => {
  it('reads it on for a room never set', () => {
    expect(readRoomNotificationPrefs(undefined, ROOM).desktop).toBe(true)
    expect(readRoomNotificationPrefs({ rooms: {} }, ROOM).desktop).toBe(true)
  })

  it('reads it off when the entry of the room says `desktop: false`', () => {
    const content = { rooms: { [ROOM]: { desktop: false } } }

    expect(readRoomNotificationPrefs(content, ROOM).desktop).toBe(false)
  })

  it('reads it off for that room only', () => {
    const content = { rooms: { [ROOM]: { desktop: false } } }

    expect(readRoomNotificationPrefs(content, OTHER).desktop).toBe(true)
  })

  it('reads it on when another client wrote anything but false', () => {
    for (const desktop of [true, 'false', 0, null, 'off']) {
      const content = { rooms: { [ROOM]: { desktop } } }

      expect(readRoomNotificationPrefs(content, ROOM).desktop).toBe(true)
    }
  })

  it('reads it beside the two other switches of the entry', () => {
    const content = {
      rooms: { [ROOM]: { desktop: false, follow_all_threads: true } }
    }

    expect(readRoomNotificationPrefs(content, ROOM)).toEqual({
      followAllThreads: true,
      badgeEveryMessage: false,
      desktop: false
    })
  })

  // The phone is told by a push rule, never by this account data
  it('never reads a `mobile` key of the entry as a setting of this account data', () => {
    const content = { rooms: { [ROOM]: { mobile: false } } }

    expect(readRoomNotificationPrefs(content, ROOM)).toEqual({
      followAllThreads: false,
      badgeEveryMessage: false,
      desktop: true
    })
  })
})

describe('writing « Desktop notifications » of a room', () => {
  it('writes `desktop: false` when it is turned off', () => {
    expect(withRoomNotificationPrefs(undefined, ROOM, prefs(false))).toEqual({
      rooms: { [ROOM]: { desktop: false } }
    })
  })

  it('never writes `desktop: true`: on is the absence of the key', () => {
    expect(withRoomNotificationPrefs(undefined, ROOM, prefs(true))).toEqual({
      rooms: {}
    })
  })

  it('removes `desktop: false` when it is turned back on, and the room with no key left', () => {
    const content = {
      rooms: {
        [ROOM]: { desktop: false },
        [OTHER]: { desktop: false }
      }
    }

    expect(withRoomNotificationPrefs(content, ROOM, prefs(true))).toEqual({
      rooms: { [OTHER]: { desktop: false } }
    })
  })

  it('keeps the other keys of the entry when it is turned off', () => {
    const content = {
      rooms: {
        [ROOM]: {
          follow_all_threads: true,
          mobile: false,
          sound: 'ping'
        }
      }
    }

    expect(
      withRoomNotificationPrefs(content, ROOM, {
        followAllThreads: true,
        badgeEveryMessage: false,
        desktop: false
      })
    ).toEqual({
      rooms: {
        [ROOM]: {
          follow_all_threads: true,
          mobile: false,
          sound: 'ping',
          desktop: false
        }
      }
    })
  })

  it('keeps the other keys of the entry when it is turned back on', () => {
    const content = {
      rooms: { [ROOM]: { desktop: false, badge_every_message: true } }
    }

    expect(
      withRoomNotificationPrefs(content, ROOM, {
        followAllThreads: false,
        badgeEveryMessage: true,
        desktop: true
      })
    ).toEqual({ rooms: { [ROOM]: { badge_every_message: true } } })
  })

  it('keeps Desktop off when another switch of the room changes', () => {
    const content = { rooms: { [ROOM]: { desktop: false } } }

    expect(
      withRoomNotificationPrefs(content, ROOM, {
        followAllThreads: true,
        badgeEveryMessage: false,
        desktop: false
      })
    ).toEqual({
      rooms: { [ROOM]: { desktop: false, follow_all_threads: true } }
    })
  })

  it('reads back what it wrote', () => {
    const saved = {
      followAllThreads: true,
      badgeEveryMessage: true,
      desktop: false
    }

    expect(
      readRoomNotificationPrefs(
        withRoomNotificationPrefs(undefined, ROOM, saved),
        ROOM
      )
    ).toEqual(saved)
  })
})
