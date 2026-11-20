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
 * « Mobile notifications » off (Clément, 2026-11-20) is the user override
 * rule `app.twake.chat.push_off.<roomId>`, without actions, so that the
 * server pushes nothing for the room. matrix-js-sdk evaluates the user
 * override rules right after `.m.rule.master`, before `.m.rule.is_user_mention`:
 * read as is, that rule would make every mention of the room no mention.
 * The need: Mobile concerns the phone alone. In the app a mention stays a
 * mention (badge, Activity, mention count), and at « Mentions only » the tab
 * still tells it while Desktop is on. The highlight is read as if the rules
 * of Mobile off were not there, master rule on or off (as D652 does for the
 * master rule), the SDK's kept actions included.
 */

const ME = '@me:twake.app'
const BOB = '@bob:twake.app'
const ROOM_ID = '!room:twake.app'
const OTHER_ID = '!other:twake.app'

const master = (enabled: boolean): IPushRule => ({
  rule_id: '.m.rule.master',
  default: true,
  enabled,
  conditions: [],
  actions: []
})

/** Mobile off, as the app writes it. */
const pushOff = (roomId: string): IPushRule => ({
  rule_id: `app.twake.chat.push_off.${roomId}`,
  default: false,
  enabled: true,
  conditions: [
    { kind: ConditionKind.EventMatch, key: 'room_id', pattern: roomId },
    { kind: ConditionKind.EventMatch, key: 'type', pattern: 'm.room.*' }
  ],
  actions: []
})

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

/** The level « Nothing »: an override rule without actions on the room id. */
const nothing: IPushRule = {
  rule_id: ROOM_ID,
  default: false,
  enabled: true,
  conditions: [
    { kind: ConditionKind.EventMatch, key: 'room_id', pattern: ROOM_ID }
  ],
  actions: []
}

/** The level « Mentions only »: a room rule without actions. */
const mentionsOnly: IPushRule = {
  rule_id: ROOM_ID,
  default: false,
  enabled: true,
  actions: []
}

const roomWith = (override: IPushRule[], room: IPushRule[] = []): Room => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  client.setPushRules({ global: { override, room, underride: [] } })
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

describe('a mention in a room with Mobile off', () => {
  it('is still a mention, master rule off', () => {
    const room = roomWith([master(false), pushOff(ROOM_ID), isUserMention])

    expect(isMention(room, mentionOfMe(), ME)).toBe(true)
  })

  it('is still a mention, master rule on', () => {
    const room = roomWith([master(true), pushOff(ROOM_ID), isUserMention])

    expect(isMention(room, mentionOfMe(), ME)).toBe(true)
  })

  // What the tab tells at « Mentions only » while Desktop is on
  it('is still a mention at « Mentions only »', () => {
    const room = roomWith(
      [master(false), pushOff(ROOM_ID), isUserMention],
      [mentionsOnly]
    )

    expect(isMention(room, mentionOfMe(), ME)).toBe(true)
  })

  it('is still none at « Nothing », as without Mobile off (D22)', () => {
    const room = roomWith([
      master(false),
      pushOff(ROOM_ID),
      nothing,
      isUserMention
    ])

    expect(isMention(room, mentionOfMe(), ME)).toBe(false)
  })

  // The SDK keeps on the event the actions it evaluated with every rule
  it('is still a mention once the client has read the event with the rule', () => {
    const room = roomWith([master(false), pushOff(ROOM_ID), isUserMention])
    const event = mentionOfMe()
    room.client.getPushActionsForEvent(event)

    expect(isMention(room, event, ME)).toBe(true)
  })

  it('is still a mention when Mobile was turned off after the client read it', () => {
    const room = roomWith([master(false), isUserMention])
    const event = mentionOfMe()
    expect(isMention(room, event, ME)).toBe(true)

    room.client.setPushRules({
      global: {
        override: [master(false), pushOff(ROOM_ID), isUserMention],
        room: [],
        underride: []
      }
    })

    expect(isMention(room, event, ME)).toBe(true)
  })

  it('a message that names nobody is still no mention', () => {
    const room = roomWith([master(false), pushOff(ROOM_ID), isUserMention])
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
 * Performance: Mobile off in another room changes nothing here, the actions
 * the client keeps for the event are taken as before (D652, master off).
 */
describe('the push actions of a message, with Mobile off in another room', () => {
  it('takes the highlight the client keeps for the event', () => {
    const room = roomWith([master(false), pushOff(OTHER_ID), isUserMention])
    const read = jest
      .spyOn(room.client, 'getPushActionsForEvent')
      .mockReturnValue({ notify: true, tweaks: { highlight: true } })
    counter += 1
    const event = new MatrixEvent({
      event_id: `$plain${String(counter)}`,
      room_id: ROOM_ID,
      sender: BOB,
      type: 'm.room.message',
      origin_server_ts: 1_000,
      content: { msgtype: 'm.text', body: 'lunch?' }
    })

    expect(isMention(room, event, ME)).toBe(true)
    expect(read).toHaveBeenCalledWith(event)
  })
})
