import {
  ConditionKind,
  createClient,
  MatrixEvent,
  PushRuleActionName,
  Room,
  TweakName,
  type IPushRule
} from 'matrix-js-sdk'

import { isMention } from './isShownMessage'

/*
 * « Do not disturb » is the master push rule (Clément, 2026-11-10): while it
 * is enabled the server pushes nothing, but the app keeps its own counts.
 * A mention stays a mention (the badge, the Activity, the mention count of
 * the room): the highlight is read as if the master rule were off.
 */

const ME = '@me:twake.app'
const BOB = '@bob:twake.app'
const ROOM_ID = '!room:twake.app'

const master = (enabled: boolean): IPushRule => ({
  rule_id: '.m.rule.master',
  default: true,
  enabled,
  conditions: [],
  actions: []
})

/** The intentional mention of the spec (`m.mentions`), as Synapse has it. */
const isUserMention: IPushRule = {
  rule_id: '.m.rule.is_user_mention',
  default: true,
  enabled: true,
  conditions: [
    {
      kind: ConditionKind.EventPropertyContains,
      key: 'content.m\\.mentions.user_ids',
      value: ME
    }
  ],
  actions: [
    PushRuleActionName.Notify,
    { set_tweak: TweakName.Sound, value: 'default' },
    { set_tweak: TweakName.Highlight }
  ]
}

/** A muted room: an override rule without actions on its id (D22). */
const mutedRoom: IPushRule = {
  rule_id: ROOM_ID,
  default: false,
  enabled: true,
  conditions: [
    { kind: ConditionKind.EventMatch, key: 'room_id', pattern: ROOM_ID }
  ],
  actions: []
}

const roomWith = (override: IPushRule[]): Room => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  client.setPushRules({ global: { override, underride: [] } })
  return new Room(ROOM_ID, client, ME)
}

let counter = 0
/** A new event each time: the SDK keeps the push actions on the event. */
const mentionOfMe = (): MatrixEvent => {
  counter += 1
  return new MatrixEvent({
    event_id: `$mention${String(counter)}`,
    room_id: ROOM_ID,
    sender: BOB,
    type: 'm.room.message',
    origin_server_ts: 1_000,
    content: {
      msgtype: 'm.text',
      body: 'Me, can you look?',
      'm.mentions': { user_ids: [ME] }
    }
  })
}

describe('a mention, while « Do not disturb » is on', () => {
  it('is a mention with the master rule off', () => {
    const room = roomWith([master(false), isUserMention])

    expect(isMention(room, mentionOfMe(), ME)).toBe(true)
  })

  it('stays a mention with the master rule on', () => {
    const room = roomWith([master(true), isUserMention])

    expect(isMention(room, mentionOfMe(), ME)).toBe(true)
  })

  it('a muted room still tells none, master rule on or off (D22)', () => {
    expect(
      isMention(
        roomWith([master(false), mutedRoom, isUserMention]),
        mentionOfMe(),
        ME
      )
    ).toBe(false)
    expect(
      isMention(
        roomWith([master(true), mutedRoom, isUserMention]),
        mentionOfMe(),
        ME
      )
    ).toBe(false)
  })

  it('a message that names nobody is still no mention with the master rule on', () => {
    const room = roomWith([master(true), isUserMention])
    counter += 1
    const plain = new MatrixEvent({
      event_id: `$plain${String(counter)}`,
      room_id: ROOM_ID,
      sender: BOB,
      type: 'm.room.message',
      origin_server_ts: 1_000,
      content: { msgtype: 'm.text', body: 'lunch?' }
    })

    expect(isMention(room, plain, ME)).toBe(false)
  })
})

/*
 * Performance: while the master rule is off, the highlight is the one the
 * client already keeps for the event (`getPushActionsForEvent`), never
 * evaluated again for each message; only while it is on is it evaluated
 * without the master rule.
 */
describe('the push actions of a message, read for a mention', () => {
  /** A message that names nobody: evaluated, it is no mention. */
  const plain = (): MatrixEvent => {
    counter += 1
    return new MatrixEvent({
      event_id: `$plain${String(counter)}`,
      room_id: ROOM_ID,
      sender: BOB,
      type: 'm.room.message',
      origin_server_ts: 1_000,
      content: { msgtype: 'm.text', body: 'lunch?' }
    })
  }
  /** The client keeps a highlight for the event: one the rules would not give. */
  const keptHighlight = (room: Room): jest.SpyInstance =>
    jest
      .spyOn(room.client, 'getPushActionsForEvent')
      .mockReturnValue({ notify: true, tweaks: { highlight: true } })

  it('master rule off: takes the highlight the client keeps for the event', () => {
    const room = roomWith([master(false), isUserMention])
    const read = keptHighlight(room)
    const event = plain()

    expect(isMention(room, event, ME)).toBe(true)
    expect(read).toHaveBeenCalledWith(event)
  })

  it('master rule on: evaluates the rules without it, not what the client keeps', () => {
    const room = roomWith([master(true), isUserMention])
    keptHighlight(room)

    expect(isMention(room, plain(), ME)).toBe(false)
  })

  it('a mention read while the master rule was on is still one once it is off', () => {
    const room = roomWith([master(true), isUserMention])
    const event = mentionOfMe()
    // Read once with the rule on: the client may keep these actions
    room.client.getPushActionsForEvent(event)
    expect(isMention(room, event, ME)).toBe(true)

    room.client.setPushRules({
      global: { override: [master(false), isUserMention], underride: [] }
    })

    expect(isMention(room, event, ME)).toBe(true)
  })
})
