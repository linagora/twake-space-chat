import { MatrixError, type MatrixClient } from 'matrix-js-sdk'

import { emptyReadState } from '@/domain/readState'

import { MatrixNotificationSettings } from './MatrixNotificationSettings'
import { MatrixRoomListReader } from './MatrixRoomListReader'

// « Desktop notifications » and « Mobile notifications » of a room (Clément,
// 2026-11-20, after Slack's « Advanced settings »), both on by default:
// - Desktop off: `desktop: false` in the room's entry of the global account
//   data `app.twake.chat.room_notification_prefs` (absent = on; the other
//   keys of the entry are kept, D767).
// - Mobile off: a user override push rule `app.twake.chat.push_off.<roomId>`
//   (conditions: `event_match` `room_id` = the room and `event_match` `type`
//   = `m.room.*`, so that it silences the messages, never the ring of a call
//   (decision of the coordinator, 2026-11-20: Mobile concerns messages only);
//   actions `[]`), so the
//   server pushes nothing for the room. The switch reads the presence of
//   that rule: the server is the truth, another device's change shows live.
//   The rule must NOT change the level read for the room.
// Turning a switch back on removes `desktop: false` / deletes the rule.

const TYPE = 'app.twake.chat.room_notification_prefs'
const PUSH_RULES = 'm.push_rules'
const ROOM = '!room:twake.app'
const OTHER = '!other:twake.app'
const RULE_ID = `app.twake.chat.push_off.${ROOM}`

const ALL_ON = {
  followAllThreads: false,
  suppressRoomMention: false,
  badgeEveryMessage: false,
  desktop: true,
  mobile: true
}

/** The rule as the server sends it back in `m.push_rules`. */
const pushOffRule = (roomId: string, enabled = true): object => ({
  rule_id: `app.twake.chat.push_off.${roomId}`,
  default: false,
  enabled,
  actions: [],
  conditions: [
    { kind: 'event_match', key: 'room_id', pattern: roomId },
    { kind: 'event_match', key: 'type', pattern: 'm.room.*' }
  ]
})

const withOverrides = (...override: object[]): object => ({
  global: { override, room: [], underride: [], content: [], sender: [] }
})

/** A client whose account data the test holds, as the sync would bring it. */
function setUp(initial: { prefs?: unknown; pushRules?: unknown } = {}): {
  reader: MatrixRoomListReader
  notifications: MatrixNotificationSettings
  accountData: Map<string, unknown>
  setAccountData: jest.Mock
  addPushRule: jest.Mock
  deletePushRule: jest.Mock
  setPushRuleEnabled: jest.Mock
  notify: jest.Mock
} {
  const accountData = new Map<string, unknown>()
  if (initial.prefs !== undefined) accountData.set(TYPE, initial.prefs)
  accountData.set(PUSH_RULES, initial.pushRules ?? withOverrides())
  const setAccountData = jest.fn().mockResolvedValue({})
  const addPushRule = jest.fn().mockResolvedValue({})
  const deletePushRule = jest.fn().mockResolvedValue({})
  const setPushRuleEnabled = jest.fn().mockResolvedValue({})
  const room = (roomId: string): object => ({
    roomId,
    getAccountData: () => undefined
  })
  const client = {
    getUserId: () => '@me:twake.app',
    getRoom: (id: string) => ([ROOM, OTHER].includes(id) ? room(id) : null),
    getAccountData: (type: string) =>
      accountData.has(type)
        ? { getContent: () => accountData.get(type) }
        : undefined,
    setAccountData,
    addPushRule,
    deletePushRule,
    setPushRuleEnabled,
    setPushRuleActions: jest.fn().mockResolvedValue({}),
    on: () => undefined,
    off: () => undefined
  }
  // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
  const matrixClient = client as unknown as MatrixClient
  const notifications = new MatrixNotificationSettings(matrixClient)
  const notify = jest.fn()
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
    notify
  )
  return {
    reader,
    notifications,
    accountData,
    setAccountData,
    addPushRule,
    deletePushRule,
    setPushRuleEnabled,
    notify
  }
}

describe('MatrixRoomListReader, « Desktop notifications » of a room', () => {
  it('reads Desktop on for a room never set', async () => {
    const { reader } = setUp()

    expect((await reader.fetchRoomFlags(ROOM)).desktop ?? true).toBe(true)
  })

  it('reads Desktop off written by another client, for that room only', async () => {
    const { reader } = setUp({
      prefs: { rooms: { [ROOM]: { desktop: false } } }
    })

    expect(await reader.fetchRoomFlags(ROOM)).toMatchObject({ desktop: false })
    expect((await reader.fetchRoomFlags(OTHER)).desktop ?? true).toBe(true)
  })

  it('writes `desktop: false` into the entry of the room, keeping its other keys and the other rooms', async () => {
    const { reader, setAccountData } = setUp({
      prefs: {
        rooms: {
          [ROOM]: { follow_all_threads: true, sound: 'ping' },
          [OTHER]: { badge_every_message: true }
        }
      }
    })

    const result = await reader.saveRoomNotificationPrefs(ROOM, {
      ...ALL_ON,
      followAllThreads: true,
      desktop: false
    })

    expect(result).toEqual({ ok: true })
    expect(setAccountData).toHaveBeenCalledWith(TYPE, {
      rooms: {
        [ROOM]: { follow_all_threads: true, sound: 'ping', desktop: false },
        [OTHER]: { badge_every_message: true }
      }
    })
  })

  it('removes `desktop: false` when Desktop is turned back on, and the room left with no key', async () => {
    const { reader, setAccountData } = setUp({
      prefs: { rooms: { [ROOM]: { desktop: false } } }
    })

    await reader.saveRoomNotificationPrefs(ROOM, ALL_ON)

    expect(setAccountData).toHaveBeenCalledWith(TYPE, { rooms: {} })
  })

  it('shows Desktop off before the sync brings it back, and tells the screens', async () => {
    const { reader, notify } = setUp()

    await reader.saveRoomNotificationPrefs(ROOM, { ...ALL_ON, desktop: false })

    expect(await reader.fetchRoomFlags(ROOM)).toMatchObject({ desktop: false })
    expect(notify).toHaveBeenCalled()
  })

  it('writes no push rule when only Desktop changes', async () => {
    const { reader, addPushRule, deletePushRule } = setUp()

    await reader.saveRoomNotificationPrefs(ROOM, { ...ALL_ON, desktop: false })

    expect(addPushRule).not.toHaveBeenCalled()
    expect(deletePushRule).not.toHaveBeenCalledWith(
      'global',
      'override',
      RULE_ID
    )
  })
})

describe('MatrixRoomListReader, « Mobile notifications » of a room', () => {
  it('reads Mobile on for a room without the rule', async () => {
    const { reader } = setUp()

    expect((await reader.fetchRoomFlags(ROOM)).mobile ?? true).toBe(true)
  })

  it('reads Mobile off from the rule of the room, for that room only', async () => {
    const { reader } = setUp({ pushRules: withOverrides(pushOffRule(ROOM)) })

    expect(await reader.fetchRoomFlags(ROOM)).toMatchObject({ mobile: false })
    expect((await reader.fetchRoomFlags(OTHER)).mobile ?? true).toBe(true)
  })

  // The server is the truth: a rule another client disabled pushes again
  it('reads Mobile on when another client disabled the rule', async () => {
    const { reader } = setUp({
      pushRules: withOverrides(pushOffRule(ROOM, false))
    })

    expect((await reader.fetchRoomFlags(ROOM)).mobile ?? true).toBe(true)
  })

  it('never reads a `mobile` key of the account data as the switch', async () => {
    const { reader } = setUp({
      prefs: { rooms: { [ROOM]: { mobile: false } } }
    })

    expect((await reader.fetchRoomFlags(ROOM)).mobile ?? true).toBe(true)
  })

  it('adds the override push rule of the room when Mobile is turned off', async () => {
    const { reader, addPushRule } = setUp()

    const result = await reader.saveRoomNotificationPrefs(ROOM, {
      ...ALL_ON,
      mobile: false
    })

    expect(result).toEqual({ ok: true })
    expect(addPushRule).toHaveBeenCalledWith('global', 'override', RULE_ID, {
      actions: [],
      conditions: [
        { kind: 'event_match', key: 'room_id', pattern: ROOM },
        { kind: 'event_match', key: 'type', pattern: 'm.room.*' }
      ]
    })
  })

  it('deletes that rule, and only that one, when Mobile is turned back on', async () => {
    const { reader, deletePushRule, addPushRule } = setUp({
      pushRules: withOverrides(pushOffRule(ROOM))
    })

    const result = await reader.saveRoomNotificationPrefs(ROOM, ALL_ON)

    expect(result).toEqual({ ok: true })
    expect(deletePushRule).toHaveBeenCalledWith('global', 'override', RULE_ID)
    // The rules of the level of the room are its id: never touched here
    expect(deletePushRule).not.toHaveBeenCalledWith(
      'global',
      expect.anything(),
      ROOM
    )
    expect(addPushRule).not.toHaveBeenCalled()
  })

  it('writes no push rule when another switch changes and Mobile stays on', async () => {
    const { reader, addPushRule } = setUp()

    await reader.saveRoomNotificationPrefs(ROOM, {
      ...ALL_ON,
      followAllThreads: true
    })

    expect(addPushRule).not.toHaveBeenCalled()
  })

  it('never writes `mobile` into the account data', async () => {
    const { reader, setAccountData } = setUp()

    await reader.saveRoomNotificationPrefs(ROOM, {
      ...ALL_ON,
      followAllThreads: true,
      mobile: false
    })

    for (const [, content] of setAccountData.mock.calls as [
      string,
      { rooms?: Record<string, object> }
    ][]) {
      expect(content.rooms?.[ROOM] ?? {}).not.toHaveProperty('mobile')
    }
  })

  it('shows Mobile off before the sync brings the rule back, and tells the screens', async () => {
    const { reader, notify } = setUp()

    await reader.saveRoomNotificationPrefs(ROOM, { ...ALL_ON, mobile: false })

    expect(await reader.fetchRoomFlags(ROOM)).toMatchObject({ mobile: false })
    expect(notify).toHaveBeenCalled()
  })

  it('follows another device that deletes the rule after the save came back', async () => {
    const { reader, accountData } = setUp()
    await reader.saveRoomNotificationPrefs(ROOM, { ...ALL_ON, mobile: false })
    // The sync echoes the rule
    accountData.set(PUSH_RULES, withOverrides(pushOffRule(ROOM)))
    await reader.fetchRoomFlags(ROOM)

    // Another device turns Mobile back on
    accountData.set(PUSH_RULES, withOverrides())

    expect((await reader.fetchRoomFlags(ROOM)).mobile ?? true).toBe(true)
  })

  it('follows another device that adds the rule', async () => {
    const { reader, accountData } = setUp()
    expect((await reader.fetchRoomFlags(ROOM)).mobile ?? true).toBe(true)

    accountData.set(PUSH_RULES, withOverrides(pushOffRule(ROOM)))

    expect(await reader.fetchRoomFlags(ROOM)).toMatchObject({ mobile: false })
  })

  it('says a refused push rule failed, and keeps Mobile on', async () => {
    const { reader, addPushRule } = setUp()
    addPushRule.mockRejectedValue(new Error('M_FORBIDDEN'))

    const result = await reader.saveRoomNotificationPrefs(ROOM, {
      ...ALL_ON,
      mobile: false
    })

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    expect((await reader.fetchRoomFlags(ROOM)).mobile ?? true).toBe(true)
  })
})

describe('MatrixRoomListReader, the level of a room whose phone is silent', () => {
  it('stays « Every message » with the rule of Mobile off', async () => {
    const { reader } = setUp({ pushRules: withOverrides(pushOffRule(ROOM)) })

    expect((await reader.fetchRoomFlags(ROOM)).notificationLevel).toBe('all')
  })

  it('stays « Every message » right after Mobile is turned off and the rule came back', async () => {
    const { reader, accountData } = setUp()

    await reader.saveRoomNotificationPrefs(ROOM, { ...ALL_ON, mobile: false })
    accountData.set(PUSH_RULES, withOverrides(pushOffRule(ROOM)))

    expect((await reader.fetchRoomFlags(ROOM)).notificationLevel).toBe('all')
  })

  // The level is written by MatrixNotificationSettings: its rules are the
  // room id, never the rule of Mobile off
  it('changing the level leaves the rule of Mobile off in place', async () => {
    const { notifications, deletePushRule } = setUp({
      pushRules: withOverrides(pushOffRule(ROOM))
    })

    for (const level of ['none', 'mentions', 'all'] as const) {
      await notifications.saveNotificationLevel(ROOM, level)
    }

    expect(deletePushRule).not.toHaveBeenCalledWith(
      'global',
      expect.anything(),
      RULE_ID
    )
  })
})

// Gaps found by react-dev (coordinator, 2026-11-20): what the server or
// another client leaves behind, and what is written when only Mobile changes
describe('MatrixRoomListReader, « Mobile notifications » against what the server holds', () => {
  it('turns off a rule another client disabled: written again and enabled', async () => {
    const { reader, accountData, addPushRule, setPushRuleEnabled } = setUp({
      pushRules: withOverrides(pushOffRule(ROOM, false))
    })

    const result = await reader.saveRoomNotificationPrefs(ROOM, {
      ...ALL_ON,
      mobile: false
    })

    expect(result).toEqual({ ok: true })
    expect(addPushRule).toHaveBeenCalledWith(
      'global',
      'override',
      RULE_ID,
      expect.objectContaining({ actions: [] })
    )
    expect(setPushRuleEnabled).toHaveBeenCalledWith(
      'global',
      'override',
      RULE_ID,
      true
    )
    // The sync brings the rule back enabled: the switch reads off
    accountData.set(PUSH_RULES, withOverrides(pushOffRule(ROOM)))
    expect(await reader.fetchRoomFlags(ROOM)).toMatchObject({ mobile: false })
  })

  it('takes a rule already gone from the server (404 on delete) as Mobile on, not a failure', async () => {
    const { reader, accountData, deletePushRule } = setUp({
      pushRules: withOverrides(pushOffRule(ROOM))
    })
    deletePushRule.mockRejectedValue(
      new MatrixError({ errcode: 'M_NOT_FOUND', error: 'Unknown rule' }, 404)
    )

    const result = await reader.saveRoomNotificationPrefs(ROOM, ALL_ON)

    expect(result).toEqual({ ok: true })
    accountData.set(PUSH_RULES, withOverrides())
    expect((await reader.fetchRoomFlags(ROOM)).mobile ?? true).toBe(true)
  })

  it('still says a delete refused for another reason failed, and keeps Mobile off', async () => {
    const { reader, deletePushRule } = setUp({
      pushRules: withOverrides(pushOffRule(ROOM))
    })
    deletePushRule.mockRejectedValue(
      new MatrixError({ errcode: 'M_UNKNOWN', error: 'Internal error' }, 500)
    )

    const result = await reader.saveRoomNotificationPrefs(ROOM, ALL_ON)

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    expect(await reader.fetchRoomFlags(ROOM)).toMatchObject({ mobile: false })
  })

  it('writes no account data when only Mobile is turned off', async () => {
    const { reader, setAccountData } = setUp()

    await reader.saveRoomNotificationPrefs(ROOM, { ...ALL_ON, mobile: false })

    expect(setAccountData).not.toHaveBeenCalled()
  })

  it('writes no account data when only Mobile is turned back on, the other settings kept', async () => {
    const { reader, setAccountData } = setUp({
      prefs: {
        rooms: { [ROOM]: { desktop: false, follow_all_threads: true } }
      },
      pushRules: withOverrides(pushOffRule(ROOM))
    })

    await reader.saveRoomNotificationPrefs(ROOM, {
      ...ALL_ON,
      followAllThreads: true,
      desktop: false,
      mobile: true
    })

    expect(setAccountData).not.toHaveBeenCalled()
  })
})
