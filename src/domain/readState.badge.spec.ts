import {
  computeRoomUnread,
  computeSilentUnread,
  computeTotalUnread,
  NO_FLAGS,
  type RoomFlags,
  type RoomReadState
} from './readState'

// « Badge every new message » of a room (Clément, 2026-11-20): a room at
// « Mentions only » or « Nothing » counts its unread messages in its row and
// in the totals like a room at « Every message ». At « Every message » the
// switch changes nothing. (Its notifications do not change: see
// notifications.badge.spec.ts.)

const state: RoomReadState = {
  roomId: '!room:twake.app',
  main: { unreadCount: 4, mentionCount: 0, latestEventId: '$e' },
  threads: []
}

const flags = (
  notificationLevel: RoomFlags['notificationLevel'],
  badgeEveryMessage: boolean
): RoomFlags => ({ ...NO_FLAGS, notificationLevel, badgeEveryMessage })

describe('a « mentions only » room that badges every new message', () => {
  it('counts its unread messages in its row', () => {
    expect(computeRoomUnread(state, flags('mentions', true)).unreadCount).toBe(
      4
    )
  })

  it('shows them as a count, no longer in grey', () => {
    expect(computeSilentUnread(state, flags('mentions', true))).toBe(0)
  })

  it('counts them in the totals (Chat badge, title of the tab)', () => {
    const total = computeTotalUnread([
      computeRoomUnread(state, flags('mentions', true)),
      computeRoomUnread(state, flags('all', false))
    ])

    expect(total.unreadCount).toBe(8)
  })
})

describe('a « nothing » room that badges every new message', () => {
  it('counts its unread messages in its row', () => {
    expect(computeRoomUnread(state, flags('none', true)).unreadCount).toBe(4)
  })

  it('counts them in the totals', () => {
    expect(
      computeTotalUnread([computeRoomUnread(state, flags('none', true))])
        .unreadCount
    ).toBe(4)
  })

  it('shows nothing in grey', () => {
    expect(computeSilentUnread(state, flags('none', true))).toBe(0)
  })
})

describe('the switch off, as before', () => {
  it('leaves a « mentions only » room out of the totals, in grey on its row', () => {
    expect(computeRoomUnread(state, flags('mentions', false)).unreadCount).toBe(
      0
    )
    expect(computeSilentUnread(state, flags('mentions', false))).toBe(4)
  })

  it('leaves a « nothing » room with no count', () => {
    expect(computeRoomUnread(state, flags('none', false)).unreadCount).toBe(0)
    expect(computeSilentUnread(state, flags('none', false))).toBe(0)
  })
})

describe('an « every message » room', () => {
  it('counts the same, switch on or off', () => {
    expect(computeRoomUnread(state, flags('all', true))).toEqual(
      computeRoomUnread(state, flags('all', false))
    )
    expect(computeSilentUnread(state, flags('all', true))).toBe(0)
  })
})

describe('the threads of a room that badges every new message', () => {
  it('still count only the threads the user follows', () => {
    const withThreads: RoomReadState = {
      ...state,
      threads: [
        {
          threadId: '$followed',
          unreadCount: 2,
          mentionCount: 0,
          latestEventId: '$f',
          isParticipating: true
        },
        {
          threadId: '$alien',
          unreadCount: 5,
          mentionCount: 0,
          latestEventId: '$a',
          isParticipating: false
        }
      ]
    }

    expect(
      computeRoomUnread(withThreads, flags('mentions', true)).unreadCount
    ).toBe(6)
  })
})
