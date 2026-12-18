import { readNotificationLevel } from './roomFlags'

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
