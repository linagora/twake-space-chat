import {
  ConditionKind,
  createClient,
  EventType,
  MatrixEvent,
  PushRuleActionName,
  TweakName,
  type IPushRule,
  type MatrixClient,
  type PushRuleAction
} from 'matrix-js-sdk'

import { pushActionsWithoutMaster } from './pushActionsWithoutMaster'

// « Suppress @room » of a room (Clément, 2026-12-10): the rule
// `app.twake.chat.suppress_room_mention.<roomId>` takes the highlight off an
// @room of that room. Unlike the push-off rule of « Mobile notifications »
// (D770), which only stops the server and which the app ignores, this rule is
// about what the user sees: the app must NOT ignore it, so that the mention
// count and the highlight drop for an @room in that room, with « Do not
// disturb » (the master rule) on or off.

const ROOM = '!room:twake.app'
const OTHER = '!other:twake.app'
const NOTIFY_WITH_SOUND: PushRuleAction[] = [
  PushRuleActionName.Notify,
  { set_tweak: TweakName.Sound, value: 'default' }
]

const roomMentionRule: IPushRule = {
  rule_id: '.m.rule.is_room_mention',
  default: true,
  enabled: true,
  conditions: [
    {
      kind: ConditionKind.EventPropertyIs,
      key: 'content.m\\.mentions.room',
      value: true
    }
  ],
  actions: [
    PushRuleActionName.Notify,
    { set_tweak: TweakName.Highlight, value: true }
  ]
}

const suppress = (actions: PushRuleAction[], roomId = ROOM): IPushRule => ({
  rule_id: `app.twake.chat.suppress_room_mention.${roomId}`,
  default: false,
  enabled: true,
  actions,
  conditions: [
    { kind: ConditionKind.EventMatch, key: 'room_id', pattern: roomId },
    {
      kind: ConditionKind.EventPropertyIs,
      key: 'content.m\\.mentions.room',
      value: true
    }
  ]
})

const master = (enabled: boolean): IPushRule => ({
  rule_id: '.m.rule.master',
  default: true,
  enabled,
  conditions: [],
  actions: []
})

const message = (roomId: string, isRoomMention: boolean): MatrixEvent =>
  new MatrixEvent({
    event_id: `$${Math.random().toString(36).slice(2)}`,
    room_id: roomId,
    type: EventType.RoomMessage,
    sender: '@bob:twake.app',
    content: {
      msgtype: 'm.text',
      body: isRoomMention ? '@room standup' : 'standup',
      ...(isRoomMention && { 'm.mentions': { room: true } })
    }
  })

function clientWith(...override: IPushRule[]): MatrixClient {
  const client = createClient({
    baseUrl: 'https://twake.app',
    userId: '@me:twake.app'
  })
  // The rules as sliding sync brings them: user rules before the default ones
  client.pushRules = {
    global: {
      override: [...override, roomMentionRule],
      content: [],
      room: [],
      sender: [],
      underride: []
    }
  }
  return client
}

describe('an @room in a room with « Suppress @room » on', () => {
  it('highlights without the rule (the default of the spec), as the control', () => {
    const client = clientWith()

    const actions = pushActionsWithoutMaster(client, message(ROOM, true))

    expect(actions.tweaks.highlight).toBe(true)
  })

  it('is no highlight at « All messages »: it notifies as an ordinary message', () => {
    const client = clientWith(suppress(NOTIFY_WITH_SOUND))

    const actions = pushActionsWithoutMaster(client, message(ROOM, true))

    expect(actions.notify).toBe(true)
    expect(actions.tweaks.highlight).toBeFalsy()
  })

  it('notifies nothing at « Only @mentions » or « Nothing »', () => {
    const client = clientWith(suppress([]))

    const actions = pushActionsWithoutMaster(client, message(ROOM, true))

    expect(actions.notify).toBe(false)
    expect(actions.tweaks.highlight).toBeFalsy()
  })

  it('stays no highlight with « Do not disturb » on: the app does not ignore this rule', () => {
    const client = clientWith(master(true), suppress(NOTIFY_WITH_SOUND))

    const actions = pushActionsWithoutMaster(client, message(ROOM, true))

    expect(actions.tweaks.highlight).toBeFalsy()
  })

  it('is still a highlight in another room', () => {
    const client = clientWith(suppress(NOTIFY_WITH_SOUND))

    const actions = pushActionsWithoutMaster(client, message(OTHER, true))

    expect(actions.tweaks.highlight).toBe(true)
  })
})
