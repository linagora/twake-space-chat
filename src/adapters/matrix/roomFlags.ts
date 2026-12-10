import { EventType, type MatrixClient, type MatrixEvent } from 'matrix-js-sdk'

import {
  PUSH_OFF_RULE_PREFIX,
  SUPPRESS_ROOM_MENTION_RULE_PREFIX
} from '@/domain/extensions'
import { isRecord, readTexts } from '@/domain/json'
import {
  DEFAULT_SETTINGS,
  type NotificationLevel,
  type NotificationSettings
} from '@/domain/notifications'
import { type RoomTag } from '@/domain/readState'

/** Marked as unread (spec v1.12), and its unstable name still sent by some clients. */
export const MARKED_UNREAD_TYPES = [
  'm.marked_unread',
  'com.famedly.marked_unread'
]

interface PushRule {
  rule_id?: unknown
  enabled?: unknown
  actions?: unknown
}

/** The tags of the spec behind the places of the list (`m.tag`). */
export const MATRIX_TAGS: Record<RoomTag, string> = {
  favourite: 'm.favourite',
  low_priority: 'm.lowpriority'
}

/**
 * Where the room is filed, from the content of its `m.tag` account data.
 * A room with both tags (another client) is a favourite.
 */
export function readRoomTag(content: unknown): RoomTag | null {
  const tags = isRecord(content) && isRecord(content.tags) ? content.tags : {}
  if (MATRIX_TAGS.favourite in tags) return 'favourite'
  if (MATRIX_TAGS.low_priority in tags) return 'low_priority'
  return null
}

/** A folder of the user is a user tag of the spec: `u.<name>` (D237). */
export const FOLDER_TAG_PREFIX = 'u.'

export function readRoomFolders(content: unknown): string[] {
  const tags = isRecord(content) && isRecord(content.tags) ? content.tags : {}
  return Object.keys(tags)
    .filter(name => name.startsWith(FOLDER_TAG_PREFIX) && name.length > 2)
    .map(name => name.slice(FOLDER_TAG_PREFIX.length))
    .sort()
}

/**
 * The `m.direct` account data: the direct rooms by user. Another client may
 * have written anything there, so only lists of strings count.
 */
export function readDirectRooms(
  client: MatrixClient
): Record<string, string[]> {
  return directFrom(client.getAccountData(EventType.Direct)?.getContent())
}

/** `m.direct` as the server copy gives it: same rule. */
export function directFrom(content: unknown): Record<string, string[]> {
  if (!isRecord(content)) return {}
  return Object.fromEntries(
    Object.keys(content).map(userId => [userId, readTexts(content, userId)])
  )
}

/** The other person of each direct room, from `m.direct`. */
export function directUserByRoom(
  direct: Record<string, string[]>
): Map<string, string> {
  return new Map(
    Object.entries(direct).flatMap(([userId, ids]) =>
      ids.map(roomId => [roomId, userId] as const)
    )
  )
}

/** The other person of a direct room missing from `m.direct`: its members. */
export function directPeerGuess(
  room: { guessDMUserId(): string } | null,
  userId: string
): string | undefined {
  const guess = room?.guessDMUserId()
  return guess && guess !== userId ? guess : undefined
}

/**
 * Writes `roomId` under `userId` in `m.direct`. The account data is a whole
 * map: it is written from the server copy, not only the local one, which is
 * empty until the sync brings it, and would wipe every other conversation
 * (they would then read as groups, and a second room be made with the person).
 * True when the room was added, false when the map already listed it.
 */
export function putDirectRoom(
  client: MatrixClient,
  userId: string,
  roomId: string
): Promise<boolean> {
  return serialized(client, () => writeDirectRoom(client, userId, roomId))
}

const queues = new WeakMap<MatrixClient, Promise<unknown>>()

/**
 * One read-merge-write of an account data map at a time per client: two
 * started together both read before either writes, and the second erases the
 * first.
 */
export function serialized<T>(
  client: MatrixClient,
  task: () => Promise<T>
): Promise<T> {
  const run = (queues.get(client) ?? Promise.resolve()).then(task)
  // The next one waits for this one, whether it failed or not; its caller sees the error
  const settled = (): void => undefined
  queues.set(client, run.then(settled, settled))
  return run
}

async function writeDirectRoom(
  client: MatrixClient,
  userId: string,
  roomId: string
): Promise<boolean> {
  const local = readDirectRooms(client)
  const fromServer: unknown = await client
    .getAccountDataFromServer(EventType.Direct)
    .catch(() => null)
  const direct: Record<string, string[]> = { ...local }
  if (isRecord(fromServer)) {
    for (const id of Object.keys(fromServer)) {
      direct[id] = [
        ...new Set([...readTexts(fromServer, id), ...(direct[id] ?? [])])
      ]
    }
  }
  if (direct[userId]?.includes(roomId)) return false
  await client.setAccountData(EventType.Direct, {
    ...direct,
    [userId]: [...(direct[userId] ?? []), roomId]
  })
  return true
}

export async function addDirectRoom(
  client: MatrixClient,
  userId: string,
  roomId: string
): Promise<void> {
  await putDirectRoom(client, userId, roomId)
}

/** A rule that notifies nothing: no action, or the old `dont_notify`. */
function isSilent(rule: PushRule): boolean {
  return (
    rule.enabled !== false &&
    Array.isArray(rule.actions) &&
    rule.actions.every(action => action === 'dont_notify')
  )
}

function rulesOf(pushRules: unknown): {
  overrides: PushRule[]
  rooms: PushRule[]
  underrides: PushRule[]
} {
  const global =
    isRecord(pushRules) && isRecord(pushRules.global) ? pushRules.global : {}
  const list = (value: unknown): PushRule[] =>
    Array.isArray(value) ? (value as PushRule[]) : []
  return {
    overrides: list(global.override),
    rooms: list(global.room),
    underrides: list(global.underride)
  }
}

/**
 * The level of a room in the push rules of the user (`m.push_rules`
 * account data, which sliding sync brings): a silent override rule of the
 * room says nothing at all, a silent room rule only mentions (they come
 * from override rules, evaluated first), no rule every message.
 *
 * Both rules of a level are named by the room id, as `saveNotificationLevel`
 * writes them (D22) and other Matrix clients do. Other silent overrides that
 * match the room are not its level: a muted thread
 * (`app.twake.chat.thread.<root>`, D60), the phone kept silent
 * (`app.twake.chat.push_off.<room>`).
 */
export function readNotificationLevel(
  pushRules: unknown,
  roomId: string
): NotificationLevel {
  const { overrides, rooms } = rulesOf(pushRules)
  const isLevelRule = (rule: PushRule): boolean =>
    rule.rule_id === roomId && isSilent(rule)
  if (overrides.some(isLevelRule)) return 'none'
  if (rooms.some(isLevelRule)) return 'mentions'
  return 'all'
}

/**
 * « Mobile notifications » of a room: on unless its push-off override rule
 * is there and enabled. The server is the truth: a rule another client
 * disabled pushes again, so it reads on.
 */
export function readMobilePush(pushRules: unknown, roomId: string): boolean {
  const ruleId = `${PUSH_OFF_RULE_PREFIX}${roomId}`
  return !rulesOf(pushRules).overrides.some(
    rule => rule.rule_id === ruleId && rule.enabled !== false
  )
}

/**
 * « Suppress @room » of a room: on while its override rule is there and
 * enabled (the server is the truth).
 */
export function readSuppressRoomMention(
  pushRules: unknown,
  roomId: string
): boolean {
  const ruleId = `${SUPPRESS_ROOM_MENTION_RULE_PREFIX}${roomId}`
  return rulesOf(pushRules).overrides.some(
    rule => rule.rule_id === ruleId && rule.enabled !== false
  )
}

/** The default rules of every message, plain and encrypted, per kind of room. */
export const DIRECT_RULES = [
  '.m.rule.room_one_to_one',
  '.m.rule.encrypted_room_one_to_one'
]
export const GROUP_RULES = ['.m.rule.message', '.m.rule.encrypted']

export type EventSwitch =
  'mentionsOfMe' | 'invitations' | 'memberEvents' | 'notices'

/**
 * The rules behind each switch of the settings. Mentions: the intentional
 * ones (MSC3952) and the legacy ones on the display name and the user name.
 */
export const EVENT_RULES: Record<
  EventSwitch,
  readonly { kind: 'override' | 'content'; id: string }[]
> = {
  mentionsOfMe: [
    { kind: 'override', id: '.m.rule.is_user_mention' },
    { kind: 'override', id: '.m.rule.contains_display_name' },
    { kind: 'content', id: '.m.rule.contains_user_name' }
  ],
  invitations: [{ kind: 'override', id: '.m.rule.invite_for_me' }],
  memberEvents: [{ kind: 'override', id: '.m.rule.member_event' }],
  notices: [{ kind: 'override', id: '.m.rule.suppress_notices' }]
}

/** A kind of room notifies every message when its default rules notify. */
export function readNotificationSettings(
  pushRules: unknown
): NotificationSettings {
  const { underrides } = rulesOf(pushRules)
  const global =
    isRecord(pushRules) && isRecord(pushRules.global) ? pushRules.global : {}
  const switchOf = (key: EventSwitch): boolean => {
    const rules = EVENT_RULES[key].flatMap(({ kind, id }) =>
      (Array.isArray(global[kind]) ? (global[kind] as PushRule[]) : []).filter(
        rule => rule.rule_id === id
      )
    )
    // A server without these rules keeps the default of the spec
    return rules.length === 0
      ? DEFAULT_SETTINGS[key]
      : rules.some(
          rule =>
            rule.enabled !== false &&
            Array.isArray(rule.actions) &&
            rule.actions.includes('notify')
        )
  }
  const levelOf = (ruleIds: readonly string[]): 'all' | 'mentions' => {
    const rules = underrides.filter(
      rule => typeof rule.rule_id === 'string' && ruleIds.includes(rule.rule_id)
    )
    // The server always has them; without them, Matrix notifies everything
    return rules.length === 0 ||
      rules.some(
        rule =>
          rule.enabled !== false &&
          Array.isArray(rule.actions) &&
          rule.actions.includes('notify')
      )
      ? 'all'
      : 'mentions'
  }
  return {
    directMessages: levelOf(DIRECT_RULES),
    groups: levelOf(GROUP_RULES),
    mentionsOfMe: switchOf('mentionsOfMe'),
    invitations: switchOf('invitations'),
    memberEvents: switchOf('memberEvents'),
    notices: switchOf('notices')
  }
}

/**
 * The joined rooms made by an invitation to a direct conversation
 * (`is_direct`), by the other person: the user was invited, or invited them.
 * Another client may have accepted it without writing `m.direct`, or written
 * `m.direct` from a stale copy, and the room then read as a group of two.
 *
 * ponytail: only the members loaded ($LAZY) are read: a room the user made is
 * found once the person invited is loaded (a message of theirs, the members)
 */
export function readDirectFromInvites(
  client: MatrixClient
): Map<string, string> {
  const userId = client.getUserId()
  const found = new Map<string, string>()
  if (!userId) return found
  for (const room of client.getRooms()) {
    const own: MatrixEvent | undefined = room.getMember(userId)?.events.member
    if (own?.getContent().membership !== 'join') continue
    const inviter = directInviter(own)
    const invited = room
      .getMembers()
      .find(
        member =>
          member.userId !== userId &&
          member.events.member !== undefined &&
          directInviter(member.events.member) === userId
      )
    if (inviter !== undefined && inviter !== userId) {
      found.set(room.roomId, inviter)
    } else if (invited) {
      found.set(room.roomId, invited.userId)
    }
  }
  return found
}

/** Who sent the `is_direct` invitation this membership comes from, if any. */
function directInviter(event: MatrixEvent): string | undefined {
  const content = event.getContent()
  if (content.membership === 'invite') {
    return content.is_direct === true ? event.getSender() : undefined
  }
  const before: unknown = event.getPrevContent()
  const inviter: unknown = event.getUnsigned().prev_sender
  return isRecord(before) &&
    before.membership === 'invite' &&
    before.is_direct === true &&
    typeof inviter === 'string'
    ? inviter
    : undefined
}
