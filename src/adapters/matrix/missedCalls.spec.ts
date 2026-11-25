import {
  ConditionKind,
  createClient,
  EventType,
  MatrixEvent,
  PushRuleActionName,
  Room,
  type IContent,
  type IPushRule,
  type IPushRules
} from 'matrix-js-sdk'

import { readMissedCalls } from './missedCalls'

const ME = '@me:twake.app'
const ALICE = '@alice:twake.app'
const BOB = '@bob:twake.app'
const ROOM_ID = '!room:twake.app'
const RING_AT = 1_000_000
const LIFETIME = 90_000
const AFTER_RING = RING_AT + LIFETIME + 1
const FAR_FUTURE = 60 * 60 * 1000

let counter = 0

const makeRing = (
  options: {
    sender?: string
    at?: number
    mentions?: Record<string, unknown> | null
    senderTs?: number
  } = {}
): MatrixEvent => {
  const at = options.at ?? RING_AT
  counter += 1
  return new MatrixEvent({
    event_id: `$ring${String(counter)}`,
    room_id: ROOM_ID,
    sender: options.sender ?? ALICE,
    type: EventType.RTCNotification,
    origin_server_ts: at,
    content: {
      notification_type: 'ring',
      sender_ts: options.senderTs ?? at,
      lifetime: LIFETIME,
      ...(options.mentions === null
        ? {}
        : { 'm.mentions': options.mentions ?? { room: true } })
    }
  })
}

const makeDecline = (ring: MatrixEvent, at: number, sender = ME): MatrixEvent =>
  new MatrixEvent({
    event_id: `$decline${sender}${String(at)}`,
    room_id: ROOM_ID,
    sender,
    type: EventType.RTCDecline,
    origin_server_ts: at,
    content: {
      'm.relates_to': { rel_type: 'm.reference', event_id: ring.getId() }
    }
  })

const makeMembership = (
  sender: string,
  options: { at: number; isIn: boolean }
): MatrixEvent =>
  new MatrixEvent({
    event_id: `$member${sender}${String(options.at)}`,
    room_id: ROOM_ID,
    sender,
    type: EventType.GroupCallMemberPrefix,
    state_key: `_${sender}_DEVICE`,
    origin_server_ts: options.at,
    content: options.isIn
      ? {
          application: 'm.call',
          call_id: '',
          device_id: 'DEVICE',
          created_ts: options.at,
          expires: FAR_FUTURE
        }
      : {}
  })

const makeRoom = async (
  events: MatrixEvent[],
  accountData: Record<string, unknown> = {},
  pushRules?: IPushRules
): Promise<Room> => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  client.store.storeAccountDataEvents(
    Object.entries(accountData).map(
      ([type, content]) =>
        new MatrixEvent({ type, content: content as IContent })
    )
  )
  if (pushRules) client.setPushRules(pushRules)
  const room = new Room(ROOM_ID, client, ME)
  await room.addLiveEvents(events, { addToState: true })
  return room
}

const missedIds = async (
  events: MatrixEvent[],
  now = AFTER_RING,
  accountData: Record<string, unknown> = {},
  pushRules?: IPushRules
): Promise<(string | undefined)[]> =>
  readMissedCalls(await makeRoom(events, accountData, pushRules), ME, now).map(
    missed => missed.event.getId()
  )

describe('a missed call', () => {
  it('is the ring of someone else that ended without an answer', async () => {
    const ring = makeRing()
    expect(await missedIds([ring])).toEqual([ring.getId()])
  })

  it('is not one while the ring lasts in a group', async () => {
    const events = [
      makeMembership(ALICE, { at: RING_AT, isIn: true }),
      makeRing()
    ]
    expect(await missedIds(events, RING_AT + 1000)).toEqual([])
  })

  it('is one as soon as the caller left, the lifetime not over', async () => {
    const ring = makeRing()
    const events = [
      makeMembership(ALICE, { at: RING_AT, isIn: true }),
      ring,
      makeMembership(ALICE, { at: RING_AT + 2000, isIn: false })
    ]
    expect(await missedIds(events, RING_AT + 3000)).toEqual([ring.getId()])
  })

  // Reverses « is one when the group goes on after the ring » (Clément,
  // 2026-11-25, call card): in a channel, a missed call is inferred only once
  // the call is over, so it counts nothing while the call goes on
  it('is not one in a channel while its call goes on after the ring', async () => {
    const events = [
      makeMembership(ALICE, { at: RING_AT, isIn: true }),
      makeRing()
    ]
    expect(await missedIds(events)).toEqual([])
  })

  it('is one in a channel once its call is over, nobody left in it', async () => {
    const ring = makeRing()
    const events = [
      makeMembership(ALICE, { at: RING_AT, isIn: true }),
      ring,
      makeMembership(ALICE, { at: RING_AT + LIFETIME * 3, isIn: false })
    ]
    expect(await missedIds(events, RING_AT + LIFETIME * 4)).toEqual([
      ring.getId()
    ])
  })

  /** Alice called, Bob took it, Alice left and wrote the line of her call (D682). */
  const aliceLeftBobStays = (ring: MatrixEvent): MatrixEvent[] => [
    makeMembership(ALICE, { at: RING_AT, isIn: true }),
    ring,
    makeMembership(BOB, { at: RING_AT + 2000, isIn: true }),
    makeMembership(ALICE, { at: RING_AT + LIFETIME * 3, isIn: false }),
    new MatrixEvent({
      event_id: '$line',
      room_id: ROOM_ID,
      sender: ALICE,
      type: 'app.twake.chat.call',
      origin_server_ts: RING_AT + LIFETIME * 3,
      content: {
        intent: 'video',
        started_ts: RING_AT,
        answered_ts: RING_AT + 2000,
        ended_ts: RING_AT + LIFETIME * 3,
        'm.relates_to': { rel_type: 'm.reference', event_id: ring.getId() }
      }
    })
  ]

  // The call goes on while anyone is in it (Clément, 2026-11-25)
  it('is not one in a channel while someone is still in a call its caller left', async () => {
    const events = aliceLeftBobStays(makeRing())
    expect(await missedIds(events, RING_AT + LIFETIME * 4)).toEqual([])
  })

  it('is one in a channel once the last one left a call its caller left', async () => {
    const ring = makeRing()
    const events = [
      ...aliceLeftBobStays(ring),
      makeMembership(BOB, { at: RING_AT + LIFETIME * 5, isIn: false })
    ]
    expect(await missedIds(events, RING_AT + LIFETIME * 6)).toEqual([
      ring.getId()
    ])
  })

  it('keeps an earlier call of a channel missed while a later call goes on', async () => {
    const earlier = makeRing()
    const events = [
      earlier,
      makeMembership(BOB, { at: RING_AT + LIFETIME * 10, isIn: true }),
      makeRing({ sender: BOB, at: RING_AT + LIFETIME * 10 })
    ]
    expect(await missedIds(events, RING_AT + LIFETIME * 12)).toEqual([
      earlier.getId()
    ])
  })

  it('ends with its lifetime in a direct room too, the other still in the call', async () => {
    const ring = makeRing()
    const events = [makeMembership(ALICE, { at: RING_AT, isIn: true }), ring]
    const direct = { [EventType.Direct]: { [ALICE]: [ROOM_ID] } }
    expect(await missedIds(events, AFTER_RING, direct)).toEqual([ring.getId()])
  })

  it('is never the call of the user', async () => {
    expect(await missedIds([makeRing({ sender: ME })])).toEqual([])
  })

  it('follows the people the ring names', async () => {
    const forBob = makeRing({ mentions: { user_ids: [BOB] } })
    const forMe = makeRing({
      at: RING_AT + LIFETIME * 2,
      mentions: { user_ids: [ME, BOB] }
    })
    const noOne = makeRing({ at: RING_AT + LIFETIME * 4, mentions: null })
    expect(
      await missedIds([forBob, forMe, noOne], RING_AT + LIFETIME * 6)
    ).toEqual([forMe.getId()])
  })

  it('is not one when the user joined after the ring, on any device', async () => {
    const events = [
      makeRing(),
      makeMembership(ME, { at: RING_AT + 1000, isIn: false })
    ]
    expect(await missedIds(events)).toEqual([])
  })

  it('is not one while the user is in the call they joined before it', async () => {
    const events = [
      makeMembership(ME, { at: RING_AT - 1000, isIn: true }),
      makeRing()
    ]
    expect(await missedIds(events)).toEqual([])
  })

  it('is one when the user left an earlier call', async () => {
    const ring = makeRing()
    const events = [
      makeMembership(ME, { at: RING_AT - 1000, isIn: false }),
      ring
    ]
    expect(await missedIds(events)).toEqual([ring.getId()])
  })

  it('is not one once declined, from any device or the notification; the next ring is', async () => {
    const declined = makeRing()
    const next = makeRing({ at: RING_AT + LIFETIME * 2 })
    expect(
      await missedIds(
        [declined, makeDecline(declined, RING_AT + 1000), next],
        RING_AT + LIFETIME * 4
      )
    ).toEqual([next.getId()])
  })

  it('is one when the caller rings again after a decline, the lifetime not over', async () => {
    const declined = makeRing()
    const again = makeRing({ at: RING_AT + 30_000 })
    expect(
      await missedIds(
        [declined, makeDecline(declined, RING_AT + 5_000), again],
        RING_AT + LIFETIME * 2
      )
    ).toEqual([again.getId()])
  })

  it('stays one when someone else declined', async () => {
    const ring = makeRing()
    expect(
      await missedIds([ring, makeDecline(ring, RING_AT + 1000, BOB)])
    ).toEqual([ring.getId()])
  })

  it('is one line for the rings of one call', async () => {
    const first = makeRing()
    const second = makeRing({ sender: BOB, at: RING_AT + 1000 })
    expect(await missedIds([first, second])).toEqual([second.getId()])
  })

  it('counts a join between two rings of one call as an answer', async () => {
    const events = [
      makeRing(),
      makeMembership(ME, { at: RING_AT + 500, isIn: false }),
      makeRing({ sender: BOB, at: RING_AT + 1000 })
    ]
    expect(await missedIds(events)).toEqual([])
  })

  it('tells two calls apart past the lifetime of the first', async () => {
    const first = makeRing()
    const inTime = makeRing({ sender: BOB, at: RING_AT + LIFETIME })
    const second = makeRing({ at: RING_AT + LIFETIME * 2 + 1 })
    expect(
      await missedIds([first, inTime, second], RING_AT + LIFETIME * 4)
    ).toEqual([inTime.getId(), second.getId()])
  })

  it('joins a ring to the call before it, not to the first', async () => {
    const first = makeRing()
    const second = makeRing({ at: RING_AT + LIFETIME * 2 })
    const third = makeRing({ sender: BOB, at: RING_AT + LIFETIME * 2 + 1000 })
    expect(
      await missedIds([first, second, third], RING_AT + LIFETIME * 4)
    ).toEqual([first.getId(), third.getId()])
  })

  // In a direct room, where the lifetime ends a ring whose call goes on (D579);
  // in a channel the end of the call does (call card, 2026-11-25)
  it('ends at the very end of the lifetime', async () => {
    const ring = makeRing()
    const events = [makeMembership(ALICE, { at: RING_AT, isIn: true }), ring]
    const direct = { [EventType.Direct]: { [ALICE]: [ROOM_ID] } }
    expect(await missedIds(events, RING_AT + LIFETIME, direct)).toEqual([
      ring.getId()
    ])
  })

  it('ends on time whatever date the sender writes: a ring never lasts for ever', async () => {
    const ring = makeRing({ senderTs: RING_AT + FAR_FUTURE })
    const events = [makeMembership(ALICE, { at: RING_AT, isIn: true }), ring]
    const direct = { [EventType.Direct]: { [ALICE]: [ROOM_ID] } }
    expect(await missedIds(events, AFTER_RING, direct)).toEqual([ring.getId()])
  })

  /*
   * The caller's clock 72 s slow (matrix.linagora.com, 2026-11-25): the ring
   * came with a `sender_ts` 72.683 s behind its `origin_server_ts`. Measured
   * from the sender date it was over on arrival, and the user saw « Missed »
   * at once while the call was on. More than 20 s behind the server, the
   * lifetime counts from the server (MSC4075, drift of clocks). In a direct
   * room, where the lifetime decides (D579).
   */
  describe('whose caller clock is slow', () => {
    const SKEW = 72_683
    const direct = { [EventType.Direct]: { [ALICE]: [ROOM_ID] } }
    const slowRing = (): MatrixEvent =>
      new MatrixEvent({
        event_id: '$slow',
        room_id: ROOM_ID,
        sender: ALICE,
        type: EventType.RTCNotification,
        origin_server_ts: RING_AT,
        content: {
          notification_type: 'ring',
          sender_ts: RING_AT - SKEW,
          lifetime: 60_000,
          'm.mentions': { room: true }
        }
      })
    const inCall = (): MatrixEvent[] => [
      makeMembership(ALICE, { at: RING_AT - 1_000, isIn: true }),
      slowRing()
    ]

    it('is not one 2 s after the ring reached the server, the caller in the call', async () => {
      expect(await missedIds(inCall(), RING_AT + 2_000, direct)).toEqual([])
    })

    it('is not one until a minute after the ring reached the server', async () => {
      expect(await missedIds(inCall(), RING_AT + 59_999, direct)).toEqual([])
    })

    it('is one once that minute is over, nobody having answered', async () => {
      expect(await missedIds(inCall(), RING_AT + 60_000, direct)).toEqual([
        '$slow'
      ])
    })
  })

  it('counts an answer or a refusal in the very same millisecond', async () => {
    const joined = [
      makeRing(),
      makeMembership(ME, { at: RING_AT, isIn: false })
    ]
    expect(await missedIds(joined)).toEqual([])
    const ring = makeRing()
    expect(await missedIds([ring, makeDecline(ring, RING_AT)])).toEqual([])
  })

  describe('can be called back', () => {
    const canCallBack = async (
      events: MatrixEvent[],
      accountData: Record<string, unknown> = {}
    ): Promise<boolean | undefined> =>
      readMissedCalls(await makeRoom(events, accountData), ME, AFTER_RING)[0]
        ?.canCallBack

    it('in a direct room', async () => {
      const direct = { [EventType.Direct]: { [ALICE]: [ROOM_ID] } }
      expect(await canCallBack([makeRing()], direct)).toBe(true)
    })

    // A missed call of a channel is listed once its call is over (call card,
    // 2026-11-25): one that goes on is a later call
    it('in a group where a later call goes on', async () => {
      const later = RING_AT + LIFETIME * 10
      const events = [
        makeRing(),
        makeMembership(BOB, { at: later, isIn: true }),
        makeRing({ sender: BOB, at: later })
      ]
      expect(
        readMissedCalls(await makeRoom(events), ME, later + LIFETIME * 2)[0]
          ?.canCallBack
      ).toBe(true)
    })

    it('not in a group whose call is over: it would ring everyone', async () => {
      expect(await canCallBack([makeRing()])).toBe(false)
    })
  })

  it('leaves the rings of someone the user ignores out', async () => {
    const room = await makeRoom([makeRing()], {
      [EventType.IgnoredUserList]: { ignored_users: { [ALICE]: {} } }
    })
    expect(readMissedCalls(room, ME, AFTER_RING)).toEqual([])
  })

  it('leaves a deleted ring out', async () => {
    const ring = makeRing()
    ring.makeRedacted(
      new MatrixEvent({ type: EventType.RoomRedaction, sender: ALICE }),
      new Room(ROOM_ID, createClient({ baseUrl: 'https://x' }), ME)
    )
    expect(await missedIds([ring])).toEqual([])
  })

  it('stays silent in a muted room, as its push does', async () => {
    const ringRule = {
      rule_id: 'ring',
      default: false,
      enabled: true,
      actions: [PushRuleActionName.Notify],
      conditions: [
        {
          kind: ConditionKind.EventMatch,
          key: 'type',
          pattern: EventType.RTCNotification
        }
      ]
    }
    const muted = {
      rule_id: ROOM_ID,
      default: false,
      enabled: true,
      actions: [],
      conditions: [
        { kind: ConditionKind.EventMatch, key: 'room_id', pattern: ROOM_ID }
      ]
    }
    const ring = makeRing()
    expect(
      await missedIds([ring], AFTER_RING, {}, {
        global: { underride: [ringRule] }
      } as IPushRules)
    ).toEqual([ring.getId()])
    expect(
      await missedIds([makeRing()], AFTER_RING, {}, {
        global: { override: [muted], underride: [ringRule] }
      } as IPushRules)
    ).toEqual([])
  })
})

/*
 * « Do not disturb » is the master push rule (Clément, 2026-11-10): the
 * server pushes no ring while it is on, but a call nobody answered is still
 * a missed call (the Activity, its line, its mention), read as if the master
 * rule were off. A muted room stays silent, as without it.
 */
describe('a missed call, while « Do not disturb » is on', () => {
  const master = (enabled: boolean): IPushRule => ({
    rule_id: '.m.rule.master',
    default: true,
    enabled,
    conditions: [],
    actions: []
  })
  const ringRule: IPushRule = {
    rule_id: 'app.twake.chat.call_ring',
    default: false,
    enabled: true,
    actions: [PushRuleActionName.Notify],
    conditions: [
      {
        kind: ConditionKind.EventMatch,
        key: 'type',
        pattern: EventType.RTCNotification
      }
    ]
  }
  const muted: IPushRule = {
    rule_id: ROOM_ID,
    default: false,
    enabled: true,
    actions: [],
    conditions: [
      { kind: ConditionKind.EventMatch, key: 'room_id', pattern: ROOM_ID }
    ]
  }
  const rules = (override: IPushRule[]): IPushRules => ({
    global: { override, underride: [ringRule] }
  })

  it('is one with the master rule off', async () => {
    const ring = makeRing()
    expect(
      await missedIds([ring], AFTER_RING, {}, rules([master(false)]))
    ).toEqual([ring.getId()])
  })

  it('is still one with the master rule on', async () => {
    const ring = makeRing()
    expect(
      await missedIds([ring], AFTER_RING, {}, rules([master(true)]))
    ).toEqual([ring.getId()])
  })

  it('stays silent in a muted room with the master rule on', async () => {
    expect(
      await missedIds(
        [makeRing()],
        AFTER_RING,
        {},
        rules([master(true), muted])
      )
    ).toEqual([])
  })

  it('is none when no push rule matches the ring at all, master rule on or off', async () => {
    // The same ring, with the ring rule: missed (no default rule hides it)
    const ring = makeRing()
    expect(
      await missedIds([ring], AFTER_RING, {}, rules([master(true)]))
    ).toEqual([ring.getId()])
    const none = (enabled: boolean): IPushRules => ({
      global: { override: [master(enabled)], underride: [] }
    })

    expect(await missedIds([makeRing()], AFTER_RING, {}, none(true))).toEqual(
      []
    )
    expect(await missedIds([makeRing()], AFTER_RING, {}, none(false))).toEqual(
      []
    )
  })
})

/*
 * Performance: while the master rule is off, the push actions are those the
 * client already keeps for the event (`getPushActionsForEvent`), never
 * evaluated again for each one; only while it is on are they evaluated
 * without it.
 */
describe('the push actions of a ring, read for a missed call', () => {
  const master = (enabled: boolean): IPushRule => ({
    rule_id: '.m.rule.master',
    default: true,
    enabled,
    conditions: [],
    actions: []
  })
  /** No rule matches a ring: evaluated, it tells nobody. */
  const quiet = (enabled: boolean): IPushRules => ({
    global: { override: [master(enabled)], underride: [] }
  })
  const missedWith = async (
    pushRules: IPushRules,
    cached: { notify: boolean }
  ): Promise<{ missed: (string | undefined)[]; asked: number }> => {
    const ring = makeRing()
    const room = await makeRoom([ring], {}, pushRules)
    const read = jest
      .spyOn(room.client, 'getPushActionsForEvent')
      .mockReturnValue({ ...cached, tweaks: {} })
    const missed = readMissedCalls(room, ME, AFTER_RING).map(found =>
      found.event.getId()
    )
    return { missed, asked: read.mock.calls.length }
  }

  it('master rule off: takes what the client keeps for the ring', async () => {
    const { missed, asked } = await missedWith(quiet(false), { notify: true })

    expect(asked).toBeGreaterThan(0)
    expect(missed).toHaveLength(1)
  })

  it('master rule on: evaluates the rules without it, not what the client keeps', async () => {
    const { missed } = await missedWith(quiet(true), { notify: true })

    expect(missed).toEqual([])
  })

  it('a ring read while the master rule was on is still missed once it is off', async () => {
    const ringRule: IPushRule = {
      rule_id: 'app.twake.chat.call_ring',
      default: false,
      enabled: true,
      actions: [PushRuleActionName.Notify],
      conditions: [
        {
          kind: ConditionKind.EventMatch,
          key: 'type',
          pattern: EventType.RTCNotification
        }
      ]
    }
    const withMaster = (enabled: boolean): IPushRules => ({
      global: { override: [master(enabled)], underride: [ringRule] }
    })
    const ring = makeRing()
    const room = await makeRoom([ring], {}, withMaster(true))
    // Read once with the rule on: the client may keep these actions
    room.client.getPushActionsForEvent(ring)
    expect(readMissedCalls(room, ME, AFTER_RING)).toHaveLength(1)

    room.client.setPushRules(withMaster(false))

    expect(
      readMissedCalls(room, ME, AFTER_RING).map(found => found.event.getId())
    ).toEqual([ring.getId()])
  })
})

/*
 * « Mobile notifications » off (Clément, 2026-11-20) is the user override
 * rule `app.twake.chat.push_off.<roomId>`, without actions: the phone is told
 * nothing for the room. A call nobody answered is still a missed call in the
 * app (the Activity, its line, its mention), whatever the conditions of that
 * rule: the switch is that rule, by its id. A muted room stays silent.
 */
describe('a missed call, in a room with Mobile off', () => {
  const ringRule: IPushRule = {
    rule_id: 'app.twake.chat.call_ring',
    default: false,
    enabled: true,
    actions: [PushRuleActionName.Notify],
    conditions: [
      {
        kind: ConditionKind.EventMatch,
        key: 'type',
        pattern: EventType.RTCNotification
      }
    ]
  }
  const pushOff = (
    conditions: IPushRule['conditions'] = [
      { kind: ConditionKind.EventMatch, key: 'room_id', pattern: ROOM_ID },
      { kind: ConditionKind.EventMatch, key: 'type', pattern: 'm.room.*' }
    ]
  ): IPushRule => ({
    rule_id: `app.twake.chat.push_off.${ROOM_ID}`,
    default: false,
    enabled: true,
    actions: [],
    conditions
  })
  const muted: IPushRule = {
    rule_id: ROOM_ID,
    default: false,
    enabled: true,
    actions: [],
    conditions: [
      { kind: ConditionKind.EventMatch, key: 'room_id', pattern: ROOM_ID }
    ]
  }
  const rules = (override: IPushRule[]): IPushRules => ({
    global: { override, underride: [ringRule] }
  })

  it('is one with the rule the app writes', async () => {
    const ring = makeRing()

    expect(await missedIds([ring], AFTER_RING, {}, rules([pushOff()]))).toEqual(
      [ring.getId()]
    )
  })

  it('is one with a rule on the whole room, as another version may have written it', async () => {
    const ring = makeRing()
    const wholeRoom = pushOff([
      { kind: ConditionKind.EventMatch, key: 'room_id', pattern: ROOM_ID }
    ])

    expect(await missedIds([ring], AFTER_RING, {}, rules([wholeRoom]))).toEqual(
      [ring.getId()]
    )
  })

  it('stays silent when the room is muted too', async () => {
    const wholeRoom = pushOff([
      { kind: ConditionKind.EventMatch, key: 'room_id', pattern: ROOM_ID }
    ])

    expect(
      await missedIds([makeRing()], AFTER_RING, {}, rules([wholeRoom, muted]))
    ).toEqual([])
  })
})
