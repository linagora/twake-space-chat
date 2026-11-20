import { readNotificationLevel } from './roomFlags'

// « Mobile notifications » of a room (Clément, 2026-11-20): off, the server
// pushes nothing for the room, through a user override push rule
// `app.twake.chat.push_off.<roomId>` (`event_match` `room_id` = the room and
// `type` = `m.room.*`, actions `[]`). This rule must NOT change the level read for the room: the
// room stays « Every message », « Mentions only » or « Nothing » as it was.

const ROOM = '!a:t'

const pushOff = (roomId: string): object => ({
  rule_id: `app.twake.chat.push_off.${roomId}`,
  default: false,
  enabled: true,
  actions: [],
  conditions: [
    { kind: 'event_match', key: 'room_id', pattern: roomId },
    { kind: 'event_match', key: 'type', pattern: 'm.room.*' }
  ]
})

/** The rule of the level « Nothing », as the app writes it (D22). */
const nothing = (roomId: string): object => ({
  rule_id: roomId,
  default: false,
  enabled: true,
  actions: [],
  conditions: [{ kind: 'event_match', key: 'room_id', pattern: roomId }]
})

describe('the level of a room whose phone is silent', () => {
  it('stays « Every message » with the rule that silences the phone', () => {
    const rules = { global: { override: [pushOff(ROOM)] } }

    expect(readNotificationLevel(rules, ROOM)).toBe('all')
  })

  it('stays « Mentions only » with that rule beside the room rule', () => {
    const rules = {
      global: {
        override: [pushOff(ROOM)],
        room: [{ rule_id: ROOM, enabled: true, actions: [] }]
      }
    }

    expect(readNotificationLevel(rules, ROOM)).toBe('mentions')
  })

  it('still reads « Nothing » from the rule of that level, with the phone silent too', () => {
    const rules = { global: { override: [pushOff(ROOM), nothing(ROOM)] } }

    expect(readNotificationLevel(rules, ROOM)).toBe('none')
  })
})

// Found while writing lot D, same function, same cause (a silent override
// rule that names the room in its conditions reads as « Nothing »): a muted
// thread (D60) writes `app.twake.chat.thread.<root>`, silent, with the
// condition `room_id` = the room. Muting a thread must not set the whole
// room to « Nothing ». Reported apart from lot D.
describe('the level of a room with a muted thread', () => {
  it('stays « Every message » when one of its threads is muted', () => {
    const rules = {
      global: {
        override: [
          {
            rule_id: 'app.twake.chat.thread.$root',
            default: false,
            enabled: true,
            actions: [],
            conditions: [
              { kind: 'event_match', key: 'room_id', pattern: ROOM },
              {
                kind: 'event_property_is',
                key: 'content.m\\.relates_to.rel_type',
                value: 'm.thread'
              },
              {
                kind: 'event_property_is',
                key: 'content.m\\.relates_to.event_id',
                value: '$root'
              }
            ]
          }
        ]
      }
    }

    expect(readNotificationLevel(rules, ROOM)).toBe('all')
  })
})
