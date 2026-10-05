import { isRoomMuted } from './roomFlags'

const ROOM = '!a:t'

describe('isRoomMuted', () => {
  it('reads the override rule clients write today', () => {
    const rules = {
      global: {
        override: [
          {
            rule_id: ROOM,
            enabled: true,
            actions: [],
            conditions: [{ kind: 'event_match', key: 'room_id', pattern: ROOM }]
          }
        ]
      }
    }

    expect(isRoomMuted(rules, ROOM)).toBe(true)
    expect(isRoomMuted(rules, '!other:t')).toBe(false)
  })

  it('reads the old room rule with dont_notify', () => {
    const rules = {
      global: {
        room: [{ rule_id: ROOM, enabled: true, actions: ['dont_notify'] }]
      }
    }

    expect(isRoomMuted(rules, ROOM)).toBe(true)
  })

  it('does not count a disabled rule or one that notifies', () => {
    const rules = {
      global: {
        room: [
          { rule_id: ROOM, enabled: false, actions: [] },
          { rule_id: '!b:t', enabled: true, actions: ['notify'] }
        ]
      }
    }

    expect(isRoomMuted(rules, ROOM)).toBe(false)
    expect(isRoomMuted(rules, '!b:t')).toBe(false)
    expect(isRoomMuted(undefined, ROOM)).toBe(false)
  })
})
