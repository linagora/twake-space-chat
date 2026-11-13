import { type Contact } from './contact'
import {
  MAX_PREFILLED_ATTENDEES,
  newEventUrl,
  pickAttendees,
  type MeetingAttendees
} from './meeting'

const OWN = '@alice:twake.test'

const member = (
  userId: string,
  isBot = false
): { userId: string; isBot: boolean } => ({ userId, isBot })

const person = (userId: string, emails: readonly string[]): Contact => ({
  userId,
  displayName: userId,
  firstName: null,
  lastName: null,
  emails,
  phones: [],
  avatarUrl: null
})

describe('pickAttendees', () => {
  it('invites the other members by the address in the address book', () => {
    expect(
      pickAttendees(
        [member(OWN), member('@bob:twake.test')],
        [
          person(OWN, ['alice@twake.test']),
          person('@bob:twake.test', ['bob@twake.test'])
        ],
        OWN
      )
    ).toEqual({ emails: ['bob@twake.test'], missingCount: 0 })
  })

  it('counts a person without an address, never a bot', () => {
    expect(
      pickAttendees(
        [
          member('@carol:other.test'),
          member('@dan:twake.test'),
          member('@bot_x:twake.test', true)
        ],
        [person('@dan:twake.test', [])],
        OWN
      )
    ).toEqual({ emails: [], missingCount: 2 })
  })

  describe('at the limit of what a link can carry', () => {
    const inRoomOf = (count: number): MeetingAttendees => {
      const ids = Array.from(
        { length: count },
        (_, i) => `@u${String(i)}:t.test`
      )
      return pickAttendees(
        ids.map(id => member(id)),
        ids.map(id => person(id, [`${id.slice(1)}@t.test`])),
        OWN
      )
    }

    it('prefills everybody', () => {
      expect(inRoomOf(MAX_PREFILLED_ATTENDEES).emails).toHaveLength(
        MAX_PREFILLED_ATTENDEES
      )
    })

    it('prefills nobody past it', () => {
      const count = MAX_PREFILLED_ATTENDEES + 1
      expect(inRoomOf(count)).toEqual({ emails: [], missingCount: count })
    })
  })
})

describe('newEventUrl', () => {
  it('names each attendee, their address escaped', () => {
    const url = new URL(
      newEventUrl('https://calendar.twake.test', [
        'bob+team@twake.test',
        'carol@twake.test'
      ])
    )

    expect(url.origin + url.pathname).toBe(
      'https://calendar.twake.test/newEvent'
    )
    expect(url.searchParams.getAll('attendee')).toEqual([
      'bob+team@twake.test',
      'carol@twake.test'
    ])
  })

  it('opens an empty form without an attendee', () => {
    expect(newEventUrl('https://calendar.twake.test', [])).toBe(
      'https://calendar.twake.test/newEvent'
    )
  })
})
