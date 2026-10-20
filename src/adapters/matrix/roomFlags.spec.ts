import { MatrixEvent, type MatrixClient } from 'matrix-js-sdk'

import { DEFAULT_SETTINGS } from '@/domain/notifications'

import {
  readDirectRooms,
  readDirectFromInvites,
  readNotificationLevel,
  readNotificationSettings,
  readRoomFolders,
  readRoomTag
} from './roomFlags'

const ROOM = '!a:t'

const overrideOn = (roomId: string, actions: unknown[]): object => ({
  rule_id: roomId,
  enabled: true,
  actions,
  conditions: [{ kind: 'event_match', key: 'room_id', pattern: roomId }]
})

describe('readNotificationLevel', () => {
  it('reads nothing at all from a silent override rule on the room', () => {
    const rules = { global: { override: [overrideOn(ROOM, [])] } }

    expect(readNotificationLevel(rules, ROOM)).toBe('none')
    expect(readNotificationLevel(rules, '!other:t')).toBe('all')
  })

  it('reads mentions only from a silent room rule, old dont_notify included', () => {
    const rules = {
      global: {
        room: [
          { rule_id: ROOM, enabled: true, actions: ['dont_notify'] },
          { rule_id: '!b:t', enabled: true, actions: [] }
        ]
      }
    }

    expect(readNotificationLevel(rules, ROOM)).toBe('mentions')
    expect(readNotificationLevel(rules, '!b:t')).toBe('mentions')
  })

  it('reads every message without rule, or with a disabled or loud one', () => {
    const rules = {
      global: {
        room: [
          { rule_id: ROOM, enabled: false, actions: [] },
          { rule_id: '!b:t', enabled: true, actions: ['notify'] }
        ]
      }
    }

    expect(readNotificationLevel(rules, ROOM)).toBe('all')
    expect(readNotificationLevel(rules, '!b:t')).toBe('all')
    expect(readNotificationLevel(undefined, ROOM)).toBe('all')
  })
})

describe('readNotificationSettings', () => {
  it('reads the defaults of direct and group rooms from their rules', () => {
    const rules = {
      global: {
        underride: [
          {
            rule_id: '.m.rule.room_one_to_one',
            enabled: true,
            actions: ['notify']
          },
          { rule_id: '.m.rule.message', enabled: true, actions: [] },
          { rule_id: '.m.rule.encrypted', enabled: true, actions: [] }
        ]
      }
    }

    expect(readNotificationSettings(rules)).toEqual({
      ...DEFAULT_SETTINGS,
      groups: 'mentions'
    })
    expect(readNotificationSettings(undefined)).toEqual(DEFAULT_SETTINGS)
  })

  it('reads the switches of mentions, invitations, members and notices', () => {
    const rules = {
      global: {
        override: [
          { rule_id: '.m.rule.is_user_mention', enabled: true, actions: [] },
          { rule_id: '.m.rule.invite_for_me', enabled: true, actions: [] },
          {
            rule_id: '.m.rule.member_event',
            enabled: true,
            actions: ['notify']
          },
          {
            rule_id: '.m.rule.suppress_notices',
            enabled: true,
            actions: ['notify']
          }
        ],
        content: [
          {
            rule_id: '.m.rule.contains_user_name',
            enabled: true,
            actions: ['notify']
          }
        ]
      }
    }

    expect(readNotificationSettings(rules)).toMatchObject({
      // One legacy rule still notifies
      mentionsOfMe: true,
      invitations: false,
      memberEvents: true,
      notices: true
    })
  })
})

describe('readRoomTag', () => {
  it('reads a favourite, a low priority room, or neither', () => {
    expect(readRoomTag({ tags: { 'm.favourite': { order: 0.5 } } })).toBe(
      'favourite'
    )
    expect(readRoomTag({ tags: { 'm.lowpriority': {} } })).toBe('low_priority')
    expect(readRoomTag({ tags: { 'u.work': {} } })).toBeNull()
    expect(readRoomTag(undefined)).toBeNull()
  })

  it('keeps a room tagged both ways by another client among the favourites', () => {
    expect(
      readRoomTag({ tags: { 'm.lowpriority': {}, 'm.favourite': {} } })
    ).toBe('favourite')
  })
})

describe('readDirectRooms', () => {
  const clientWith = (content: unknown): MatrixClient =>
    ({ getAccountData: () => ({ getContent: () => content }) }) as never

  it('reads the rooms by user', () => {
    expect(readDirectRooms(clientWith({ '@a:t': ['!1:t', '!2:t'] }))).toEqual({
      '@a:t': ['!1:t', '!2:t']
    })
  })

  it('keeps only lists of strings, whatever another client wrote', () => {
    expect(
      readDirectRooms(clientWith({ '@a:t': 'oops', '@b:t': ['!1:t', 3] }))
    ).toEqual({ '@a:t': [], '@b:t': ['!1:t'] })
    expect(readDirectRooms(clientWith(undefined))).toEqual({})
  })
})

describe('readDirectFromInvites', () => {
  const me = '@me:t'
  const roomWith = (
    roomId: string,
    event: object,
    others: object[] = []
  ): object => ({
    roomId,
    getMember: () => ({ events: { member: new MatrixEvent(event) } }),
    getMembers: () =>
      others.map(other => {
        const member = new MatrixEvent(other)
        return { userId: member.getStateKey(), events: { member } }
      })
  })
  const join = (prev: object, prevSender = '@bob:t'): object => ({
    type: 'm.room.member',
    state_key: me,
    content: { membership: 'join' },
    unsigned: { prev_content: prev, prev_sender: prevSender }
  })

  it('finds the rooms joined from an invitation to a direct conversation, by inviter', () => {
    // eslint-disable-next-line no-restricted-syntax -- a stub of the two calls used
    const client = {
      getUserId: () => me,
      getRooms: () => [
        roomWith('!dm:t', join({ membership: 'invite', is_direct: true })),
        roomWith('!group:t', join({ membership: 'invite' })),
        roomWith('!self:t', join({ membership: 'invite', is_direct: true }, me))
      ]
    } as unknown as MatrixClient

    expect([...readDirectFromInvites(client)]).toEqual([['!dm:t', '@bob:t']])
  })

  it('finds the rooms where the user invited someone to a direct conversation', () => {
    const created = {
      type: 'm.room.member',
      state_key: me,
      content: { membership: 'join' }
    }
    const bob = (content: object, unsigned: object = {}): object => ({
      type: 'm.room.member',
      state_key: '@bob:t',
      sender: '@bob:t',
      content,
      unsigned
    })
    // eslint-disable-next-line no-restricted-syntax -- a stub of the calls used
    const client = {
      getUserId: () => me,
      getRooms: () => [
        roomWith('!joined:t', created, [
          bob(
            { membership: 'join' },
            {
              prev_content: { membership: 'invite', is_direct: true },
              prev_sender: me
            }
          )
        ]),
        roomWith('!pending:t', created, [
          { ...bob({ membership: 'invite', is_direct: true }), sender: me }
        ]),
        roomWith('!group:t', created, [
          bob(
            { membership: 'join' },
            { prev_content: { membership: 'invite' }, prev_sender: me }
          )
        ])
      ]
    } as unknown as MatrixClient

    expect([...readDirectFromInvites(client)]).toEqual([
      ['!joined:t', '@bob:t'],
      ['!pending:t', '@bob:t']
    ])
  })
})

describe('readRoomFolders', () => {
  it('reads the u. tags, ignoring the spec tags and an empty name', () => {
    expect(
      readRoomFolders({
        tags: { 'u.Team': {}, 'u.': {}, 'm.favourite': {}, 'u.Ana': {} }
      })
    ).toEqual(['Ana', 'Team'])
    expect(readRoomFolders(undefined)).toEqual([])
  })
})
