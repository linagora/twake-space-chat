import { type MatrixClient } from 'matrix-js-sdk'

import { emptyReadState } from '@/domain/readState'

import { MatrixNotificationSettings } from './MatrixNotificationSettings'
import { MatrixRoomListReader } from './MatrixRoomListReader'

// Notification settings of a room, after Discord's (Clément, 2026-12-10):
// - « Suppress @room »: the Matrix room mention (`.m.rule.is_room_mention`,
//   spec v1.7+) is Discord's @everyone / @here. Off by default. On: a user
//   override push rule `app.twake.chat.suppress_room_mention.<roomId>` with the
//   conditions `event_match` `room_id` = the room and `event_property_is`
//   `content.m\.mentions.room` = true. Its actions follow the level of the
//   room so that an @room becomes an ordinary message, never silence unless
//   the level is silent: « All messages » → notify with the default sound (no
//   highlight); « Only @mentions » and « Nothing » → `[]`. Changing the level
//   rewrites the actions of that rule when it exists. Only the push rule holds
//   it, never the account data: the server is the truth.
// - The end of a timed mute is `mute_until` in the room's entry of
//   `app.twake.chat.room_notification_prefs`; read back as `muteUntil` in the
//   flags of the room.

const TYPE = 'app.twake.chat.room_notification_prefs'
const PUSH_RULES = 'm.push_rules'
const ROOM = '!room:twake.app'
const OTHER = '!other:twake.app'
const RULE_ID = `app.twake.chat.suppress_room_mention.${ROOM}`
const NOW = 1_800_000_000_000
const HOUR = 3_600_000

const ALL_OFF = {
  followAllThreads: false,
  badgeEveryMessage: false,
  desktop: true,
  mobile: true,
  suppressRoomMention: false
}

const NOTIFY_WITH_SOUND = ['notify', { set_tweak: 'sound', value: 'default' }]

interface Rule {
  rule_id: string
  default: boolean
  enabled: boolean
  actions: unknown[]
  conditions?: unknown[]
}

/** A server holding the push rules, answering the calls of the push rules API. */
function setUp(
  initial: { prefs?: unknown; override?: Rule[]; room?: Rule[] } = {}
): {
  reader: MatrixRoomListReader
  notifications: MatrixNotificationSettings
  setAccountData: jest.Mock
  overrideRule: (ruleId: string) => Rule | undefined
} {
  const rules = {
    override: [...(initial.override ?? [])],
    room: [...(initial.room ?? [])]
  }
  const accountData = new Map<string, unknown>()
  if (initial.prefs !== undefined) accountData.set(TYPE, initial.prefs)
  const kindOf = (kind: string): Rule[] => rules[kind as 'override' | 'room']
  const find = (kind: string, ruleId: string): Rule | undefined =>
    kindOf(kind).find(rule => rule.rule_id === ruleId)
  const notFound = (): Promise<never> =>
    Promise.reject(
      Object.assign(new Error('not found'), { errcode: 'M_NOT_FOUND' })
    )
  const setAccountData = jest.fn().mockResolvedValue({})
  const client = {
    getUserId: () => '@me:twake.app',
    getRoom: (id: string) =>
      [ROOM, OTHER].includes(id)
        ? { roomId: id, getAccountData: () => undefined }
        : null,
    getAccountData: (type: string) =>
      type === PUSH_RULES
        ? {
            getContent: () => ({
              global: {
                override: rules.override,
                room: rules.room,
                underride: [],
                content: [],
                sender: []
              }
            })
          }
        : accountData.has(type)
          ? { getContent: () => accountData.get(type) }
          : undefined,
    setAccountData,
    // A rule written again keeps the place and the enabled flag it had
    addPushRule: jest.fn(
      (
        _scope: string,
        kind: string,
        ruleId: string,
        body: { actions: unknown[]; conditions?: unknown[] }
      ) => {
        const list = kindOf(kind)
        const at = list.findIndex(rule => rule.rule_id === ruleId)
        const previous = at >= 0 ? list[at] : undefined
        const rule = {
          rule_id: ruleId,
          default: false,
          enabled: previous?.enabled ?? true,
          ...body
        }
        if (at >= 0) list[at] = rule
        else list.unshift(rule)
        return Promise.resolve({})
      }
    ),
    // « Suppress @room » is a PUT of the rule `after` the user's rules (D920)
    http: {
      authedRequest: jest.fn(
        (
          _method: string,
          path: string,
          query: { after?: string } | undefined,
          body: { actions: unknown[]; conditions?: unknown[] }
        ) => {
          const ruleId = decodeURIComponent(path.split('/').pop() ?? '')
          const list = kindOf('override')
          const at = list.findIndex(rule => rule.rule_id === ruleId)
          const previous = at >= 0 ? list[at] : undefined
          const rule = {
            rule_id: ruleId,
            default: false,
            enabled: previous?.enabled ?? true,
            ...body
          }
          if (at >= 0) list.splice(at, 1)
          const after = list.findIndex(r => r.rule_id === query?.after)
          list.splice(after + 1, 0, rule)
          return Promise.resolve({})
        }
      )
    },
    deletePushRule: jest.fn((_scope: string, kind: string, ruleId: string) => {
      const list = kindOf(kind)
      const at = list.findIndex(rule => rule.rule_id === ruleId)
      if (at < 0) return notFound()
      list.splice(at, 1)
      return Promise.resolve({})
    }),
    setPushRuleEnabled: jest.fn(
      (_scope: string, kind: string, ruleId: string, enabled: boolean) => {
        const rule = find(kind, ruleId)
        if (!rule) return notFound()
        rule.enabled = enabled
        return Promise.resolve({})
      }
    ),
    setPushRuleActions: jest.fn(
      (_scope: string, kind: string, ruleId: string, actions: unknown[]) => {
        const rule = find(kind, ruleId)
        if (!rule) return notFound()
        rule.actions = actions
        return Promise.resolve({})
      }
    ),
    on: () => undefined,
    off: () => undefined
  }
  // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
  const matrixClient = client as unknown as MatrixClient
  const notifications = new MatrixNotificationSettings(matrixClient)
  const reader = new MatrixRoomListReader(
    matrixClient,
    {} as never,
    new Map(
      [ROOM, OTHER].map(id => [id, { readState: emptyReadState(id) }])
    ) as never,
    notifications,
    new Map(),
    () => new Map(),
    () => false,
    jest.fn()
  )
  return {
    reader,
    notifications,
    setAccountData,
    overrideRule: ruleId => find('override', ruleId)
  }
}

/** The rule as the server sends it back in `m.push_rules`. */
const suppressRule = (
  actions: unknown[] = NOTIFY_WITH_SOUND,
  enabled = true,
  roomId = ROOM
): Rule => ({
  rule_id: `app.twake.chat.suppress_room_mention.${roomId}`,
  default: false,
  enabled,
  actions,
  conditions: [
    { kind: 'event_match', key: 'room_id', pattern: roomId },
    { kind: 'event_property_is', key: 'content.m\\.mentions.room', value: true }
  ]
})

/** The rule of the level « Only @mentions », as the app writes it (D22). */
const mentionsLevel: Rule = {
  rule_id: ROOM,
  default: false,
  enabled: true,
  actions: []
}

/** The rule of the level « Nothing », as the app writes it (D22). */
const nothingLevel: Rule = {
  rule_id: ROOM,
  default: false,
  enabled: true,
  actions: [],
  conditions: [{ kind: 'event_match', key: 'room_id', pattern: ROOM }]
}

describe('« Suppress @room » of a room', () => {
  it('reads off for a room that never had it', async () => {
    const { reader } = setUp()

    expect(
      (await reader.fetchRoomFlags(ROOM)).suppressRoomMention ?? false
    ).toBe(false)
  })

  it('reads on while its rule is there and enabled, for that room only', async () => {
    const { reader } = setUp({ override: [suppressRule()] })

    expect(await reader.fetchRoomFlags(ROOM)).toMatchObject({
      suppressRoomMention: true
    })
    expect(
      (await reader.fetchRoomFlags(OTHER)).suppressRoomMention ?? false
    ).toBe(false)
  })

  it('reads off when another client disabled the rule (the server is the truth)', async () => {
    const { reader } = setUp({
      override: [suppressRule(NOTIFY_WITH_SOUND, false)]
    })

    expect(
      (await reader.fetchRoomFlags(ROOM)).suppressRoomMention ?? false
    ).toBe(false)
  })

  it('does not change the level read for the room', async () => {
    const { reader } = setUp({
      override: [suppressRule([])],
      room: [mentionsLevel]
    })

    expect(await reader.fetchRoomFlags(ROOM)).toMatchObject({
      notificationLevel: 'mentions',
      suppressRoomMention: true
    })
  })

  it('turned on at « All messages » writes the override rule that notifies with the default sound, no highlight', async () => {
    const { reader, overrideRule } = setUp()

    const result = await reader.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      suppressRoomMention: true
    })

    expect(result).toEqual({ ok: true })
    expect(overrideRule(RULE_ID)).toEqual({
      rule_id: RULE_ID,
      default: false,
      enabled: true,
      actions: NOTIFY_WITH_SOUND,
      conditions: [
        { kind: 'event_match', key: 'room_id', pattern: ROOM },
        {
          kind: 'event_property_is',
          key: 'content.m\\.mentions.room',
          value: true
        }
      ]
    })
  })

  it('turned on at « Only @mentions » writes the rule with no action', async () => {
    const { reader, overrideRule } = setUp({ room: [mentionsLevel] })

    await reader.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      suppressRoomMention: true
    })

    expect(overrideRule(RULE_ID)?.actions).toEqual([])
  })

  it('turned on at « Nothing » writes the rule with no action', async () => {
    const { reader, overrideRule } = setUp({ override: [nothingLevel] })

    await reader.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      suppressRoomMention: true
    })

    expect(overrideRule(RULE_ID)?.actions).toEqual([])
  })

  it('writes the rule enabled even over one another client disabled', async () => {
    const { reader, overrideRule } = setUp({
      override: [suppressRule(NOTIFY_WITH_SOUND, false)]
    })
    // The server keeps a disabled rule disabled: the screen reads off, the user turns it on
    expect(
      (await reader.fetchRoomFlags(ROOM)).suppressRoomMention ?? false
    ).toBe(false)

    await reader.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      suppressRoomMention: true
    })

    expect(overrideRule(RULE_ID)?.enabled).toBe(true)
  })

  it('turned off deletes the rule, the rules of the other rooms stay', async () => {
    const { reader, overrideRule } = setUp({
      override: [suppressRule(), suppressRule(NOTIFY_WITH_SOUND, true, OTHER)]
    })

    const result = await reader.saveRoomNotificationPrefs(ROOM, ALL_OFF)

    expect(result).toEqual({ ok: true })
    expect(overrideRule(RULE_ID)).toBeUndefined()
    expect(
      overrideRule(`app.twake.chat.suppress_room_mention.${OTHER}`)
    ).toBeDefined()
  })

  it('turned off when the rule is already gone (another device) is a success', async () => {
    const { reader, notifications } = setUp({
      override: [suppressRule()]
    })
    // Another device deleted it after this screen read it
    await reader.saveRoomNotificationPrefs(ROOM, ALL_OFF)

    const result = await notifications.saveSuppressRoomMention(ROOM, false)

    expect(result).toEqual({ ok: true })
  })

  it('shows the switch on at once, before the sync brings the rule back', async () => {
    const { reader } = setUp()

    await reader.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      suppressRoomMention: true
    })

    expect(await reader.fetchRoomFlags(ROOM)).toMatchObject({
      suppressRoomMention: true
    })
  })

  it('writes nothing in the account data: only the push rule holds it', async () => {
    const { reader, setAccountData } = setUp()

    await reader.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      suppressRoomMention: true
    })

    expect(setAccountData).not.toHaveBeenCalled()
  })
})

describe('the level of a room with « Suppress @room » on', () => {
  it('« All messages » makes the rule notify with the default sound', async () => {
    const { notifications, overrideRule } = setUp({
      override: [suppressRule([])],
      room: [mentionsLevel]
    })

    const result = await notifications.saveNotificationLevel(ROOM, 'all')

    expect(result).toEqual({ ok: true })
    expect(overrideRule(RULE_ID)?.actions).toEqual(NOTIFY_WITH_SOUND)
  })

  it('« Only @mentions » makes the rule silent', async () => {
    const { notifications, overrideRule } = setUp({
      override: [suppressRule()]
    })

    await notifications.saveNotificationLevel(ROOM, 'mentions')

    expect(overrideRule(RULE_ID)?.actions).toEqual([])
  })

  it('« Nothing » makes the rule silent', async () => {
    const { notifications, overrideRule } = setUp({
      override: [suppressRule()]
    })

    await notifications.saveNotificationLevel(ROOM, 'none')

    expect(overrideRule(RULE_ID)?.actions).toEqual([])
  })

  it('keeps the rule where it is (still enabled, same conditions) when the level changes', async () => {
    const { notifications, overrideRule } = setUp({
      override: [suppressRule()]
    })

    await notifications.saveNotificationLevel(ROOM, 'none')
    await notifications.saveNotificationLevel(ROOM, 'all')

    expect(overrideRule(RULE_ID)).toEqual(suppressRule(NOTIFY_WITH_SOUND))
  })

  it('does not rewrite the rule of another room', async () => {
    const { notifications, overrideRule } = setUp({
      override: [suppressRule(NOTIFY_WITH_SOUND, true, OTHER)]
    })

    await notifications.saveNotificationLevel(ROOM, 'none')

    expect(
      overrideRule(`app.twake.chat.suppress_room_mention.${OTHER}`)?.actions
    ).toEqual(NOTIFY_WITH_SOUND)
  })

  it('writes no suppress rule where the user never asked for one', async () => {
    const { notifications, overrideRule } = setUp()

    await notifications.saveNotificationLevel(ROOM, 'mentions')

    expect(overrideRule(RULE_ID)).toBeUndefined()
  })
})

describe('the end of a timed mute of a room', () => {
  it('is written as `mute_until` in the entry of the room, the other keys kept', async () => {
    const { reader, setAccountData } = setUp({
      prefs: { rooms: { [ROOM]: { follow_all_threads: true } } }
    })

    const result = await reader.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      followAllThreads: true,
      muteUntil: NOW + HOUR
    })

    expect(result).toEqual({ ok: true })
    expect(setAccountData).toHaveBeenCalledWith(TYPE, {
      rooms: { [ROOM]: { follow_all_threads: true, mute_until: NOW + HOUR } }
    })
  })

  it('is read back in the flags of that room only', async () => {
    const { reader } = setUp({
      prefs: { rooms: { [ROOM]: { mute_until: NOW + HOUR } } }
    })

    expect(await reader.fetchRoomFlags(ROOM)).toMatchObject({
      muteUntil: NOW + HOUR
    })
    expect((await reader.fetchRoomFlags(OTHER)).muteUntil).toBeUndefined()
  })

  it('shows at once, before the sync brings it back', async () => {
    const { reader } = setUp()

    await reader.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      muteUntil: NOW + HOUR
    })

    expect(await reader.fetchRoomFlags(ROOM)).toMatchObject({
      muteUntil: NOW + HOUR
    })
  })

  it('is removed from the entry when the user turns it back on', async () => {
    const { reader, setAccountData } = setUp({
      prefs: { rooms: { [ROOM]: { mute_until: NOW + HOUR } } }
    })

    await reader.saveRoomNotificationPrefs(ROOM, ALL_OFF)

    expect(setAccountData).toHaveBeenCalledWith(TYPE, { rooms: {} })
    expect((await reader.fetchRoomFlags(ROOM)).muteUntil).toBeUndefined()
  })

  it('does not touch the push rules', async () => {
    const { reader, notifications } = setUp()
    const before = JSON.stringify(notifications.pushRules())

    await reader.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      muteUntil: NOW + HOUR
    })

    expect(JSON.stringify(notifications.pushRules())).toBe(before)
  })
})
