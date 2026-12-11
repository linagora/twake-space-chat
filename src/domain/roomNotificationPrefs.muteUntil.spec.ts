import {
  expiredMutes,
  readRoomNotificationPrefs,
  withRoomNotificationPrefs
} from './roomNotificationPrefs'

// A room muted for a while (Clément, 2026-12-10, after Discord's « Notification
// Settings » of a server): when the level of a room is not « All messages », the
// user picks how long: 15 min, 1 h, 3 h, 8 h, 24 h, or until they turn it back
// on. A timed choice stores its end as `mute_until` (epoch ms) in the room's
// entry of `app.twake.chat.room_notification_prefs`; no `mute_until` = until
// turned back on. When the end has passed any open client sets the room back to
// « All messages » and removes the key (`expiredMutes` tells which rooms).

const ROOM = '!room:twake.app'
const OTHER = '!other:twake.app'
const NOW = 1_800_000_000_000
const HOUR = 3_600_000

const ALL_DEFAULT = {
  followAllThreads: false,
  badgeEveryMessage: false,
  desktop: true
}

describe('reading the end of a mute', () => {
  it('reads `mute_until` of the room as its end', () => {
    const content = { rooms: { [ROOM]: { mute_until: NOW + HOUR } } }

    expect(readRoomNotificationPrefs(content, ROOM)).toMatchObject({
      muteUntil: NOW + HOUR
    })
  })

  it('reads no end for a room without `mute_until`, as « until I turn it back on »', () => {
    const content = { rooms: { [ROOM]: { follow_all_threads: true } } }

    expect(readRoomNotificationPrefs(content, ROOM).muteUntil).toBeUndefined()
  })

  it('reads the end of that room only', () => {
    const content = { rooms: { [OTHER]: { mute_until: NOW + HOUR } } }

    expect(readRoomNotificationPrefs(content, ROOM).muteUntil).toBeUndefined()
  })

  it('reads whatever another client wrote that is not a time as no end', () => {
    for (const value of ['soon', null, true, {}, [], NaN, Infinity, -5, 0]) {
      const content = { rooms: { [ROOM]: { mute_until: value } } }

      expect(readRoomNotificationPrefs(content, ROOM).muteUntil).toBeUndefined()
    }
  })

  it('leaves the other switches as they were', () => {
    const content = { rooms: { [ROOM]: { mute_until: NOW + HOUR } } }

    expect(readRoomNotificationPrefs(content, ROOM)).toEqual({
      ...ALL_DEFAULT,
      muteUntil: NOW + HOUR
    })
  })
})

describe('writing the end of a mute', () => {
  it('writes it as `mute_until` in the entry of the room', () => {
    const content = withRoomNotificationPrefs(undefined, ROOM, {
      ...ALL_DEFAULT,
      muteUntil: NOW + 3 * HOUR
    })

    expect(content).toEqual({
      rooms: { [ROOM]: { mute_until: NOW + 3 * HOUR } }
    })
  })

  it('writes no key for a room with no end (the default)', () => {
    const content = withRoomNotificationPrefs(undefined, ROOM, ALL_DEFAULT)

    expect(content).toEqual({ rooms: {} })
  })

  it('removes `mute_until` when the end goes away, keeping the other keys of the room, the unknown ones and the other rooms', () => {
    const before = {
      rooms: {
        [ROOM]: {
          mute_until: NOW + HOUR,
          follow_all_threads: true,
          sound: 'ping'
        },
        [OTHER]: { mute_until: NOW + 8 * HOUR }
      }
    }

    const content = withRoomNotificationPrefs(before, ROOM, {
      ...ALL_DEFAULT,
      followAllThreads: true
    })

    expect(content).toEqual({
      rooms: {
        [ROOM]: { follow_all_threads: true, sound: 'ping' },
        [OTHER]: { mute_until: NOW + 8 * HOUR }
      }
    })
  })

  it('leaves the room out of the map when `mute_until` was its only key', () => {
    const before = { rooms: { [ROOM]: { mute_until: NOW + HOUR } } }

    expect(withRoomNotificationPrefs(before, ROOM, ALL_DEFAULT)).toEqual({
      rooms: {}
    })
  })

  it('keeps the unknown keys of the room when it writes an end', () => {
    const before = { rooms: { [ROOM]: { sound: 'ping' } } }

    const content = withRoomNotificationPrefs(before, ROOM, {
      ...ALL_DEFAULT,
      muteUntil: NOW + HOUR
    })

    expect(content).toEqual({
      rooms: { [ROOM]: { sound: 'ping', mute_until: NOW + HOUR } }
    })
  })

  it('reads back what it wrote', () => {
    const prefs = { ...ALL_DEFAULT, desktop: false, muteUntil: NOW + HOUR }

    const content = withRoomNotificationPrefs(undefined, ROOM, prefs)

    expect(readRoomNotificationPrefs(content, ROOM)).toEqual(prefs)
  })
})

describe('the mutes whose end has passed', () => {
  it('lists the rooms whose end is before now', () => {
    const content = {
      rooms: {
        [ROOM]: { mute_until: NOW - 1000 },
        [OTHER]: { mute_until: NOW - 1 }
      }
    }

    expect(expiredMutes(content, NOW).toSorted()).toEqual([OTHER, ROOM])
  })

  it('counts a mute ending exactly now as over', () => {
    const content = { rooms: { [ROOM]: { mute_until: NOW } } }

    expect(expiredMutes(content, NOW)).toEqual([ROOM])
  })

  it('leaves a mute that ends later', () => {
    const content = { rooms: { [ROOM]: { mute_until: NOW + 1 } } }

    expect(expiredMutes(content, NOW)).toEqual([])
  })

  it('leaves a room muted until turned back on (no end)', () => {
    const content = { rooms: { [ROOM]: { follow_all_threads: true } } }

    expect(expiredMutes(content, NOW)).toEqual([])
  })

  it('lists only the rooms that are over when others are not', () => {
    const content = {
      rooms: {
        [ROOM]: { mute_until: NOW - HOUR },
        [OTHER]: { mute_until: NOW + HOUR }
      }
    }

    expect(expiredMutes(content, NOW)).toEqual([ROOM])
  })

  it('lists nothing for no account data, or one out of format', () => {
    for (const content of [undefined, null, {}, 'x', [], { rooms: 3 }]) {
      expect(expiredMutes(content, NOW)).toEqual([])
    }
  })

  it('ignores an end another client wrote that is not a time', () => {
    const content = {
      rooms: {
        [ROOM]: { mute_until: 'yesterday' },
        [OTHER]: { mute_until: null }
      }
    }

    expect(expiredMutes(content, NOW)).toEqual([])
  })
})
