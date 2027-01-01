import {
  EventType,
  type MatrixClient,
  type MatrixEvent,
  type Room
} from 'matrix-js-sdk'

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

export const MARKED_UNREAD_TYPES = [
  'm.marked_unread',
  'com.famedly.marked_unread'
]

interface PushRule {
  rule_id?: unknown
  enabled?: unknown
  actions?: unknown
}

export const MATRIX_TAGS: Record<RoomTag, string> = {
  favourite: 'm.favourite',
  low_priority: 'm.lowpriority'
}

export function readRoomTag(content: unknown): RoomTag | null {
  const tags = isRecord(content) && isRecord(content.tags) ? content.tags : {}
  if (MATRIX_TAGS.favourite in tags) return 'favourite'
  if (MATRIX_TAGS.low_priority in tags) return 'low_priority'
  return null
}

export const FOLDER_TAG_PREFIX = 'u.'

export function readRoomFolders(content: unknown): string[] {
  const tags = isRecord(content) && isRecord(content.tags) ? content.tags : {}
  return Object.keys(tags)
    .filter(name => name.startsWith(FOLDER_TAG_PREFIX) && name.length > 2)
    .map(name => name.slice(FOLDER_TAG_PREFIX.length))
    .sort()
}

export function readDirectRooms(
  client: MatrixClient
): Record<string, string[]> {
  return directFrom(client.getAccountData(EventType.Direct)?.getContent())
}

export function directFrom(content: unknown): Record<string, string[]> {
  if (!isRecord(content)) return {}
  return Object.fromEntries(
    Object.keys(content).map(userId => [userId, readTexts(content, userId)])
  )
}

export function directUserByRoom(
  direct: Record<string, string[]>
): Map<string, string> {
  return new Map(
    Object.entries(direct).flatMap(([userId, ids]) =>
      ids.map(roomId => [roomId, userId] as const)
    )
  )
}

export function directPeerGuess(
  room: { guessDMUserId(): string } | null,
  userId: string
): string | undefined {
  const guess = room?.guessDMUserId()
  return guess && guess !== userId ? guess : undefined
}

export function putDirectRoom(
  client: MatrixClient,
  userId: string,
  roomId: string
): Promise<boolean> {
  return serialized(client, () => writeDirectRoom(client, userId, roomId))
}

const queues = new WeakMap<MatrixClient, Promise<unknown>>()

export function serialized<T>(
  client: MatrixClient,
  task: () => Promise<T>
): Promise<T> {
  const run = (queues.get(client) ?? Promise.resolve()).then(task)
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

export function readMobilePush(pushRules: unknown, roomId: string): boolean {
  const ruleId = `${PUSH_OFF_RULE_PREFIX}${roomId}`
  return !rulesOf(pushRules).overrides.some(
    rule => rule.rule_id === ruleId && rule.enabled !== false
  )
}

export function readSuppressRoomMention(
  pushRules: unknown,
  roomId: string
): boolean {
  const ruleId = `${SUPPRESS_ROOM_MENTION_RULE_PREFIX}${roomId}`
  return rulesOf(pushRules).overrides.some(
    rule => rule.rule_id === ruleId && rule.enabled !== false
  )
}

export const DIRECT_RULES = [
  '.m.rule.room_one_to_one',
  '.m.rule.encrypted_room_one_to_one'
]
export const GROUP_RULES = ['.m.rule.message', '.m.rule.encrypted']

export type EventSwitch =
  'mentionsOfMe' | 'invitations' | 'memberEvents' | 'notices'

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

export function readDirectFromInvites(
  client: MatrixClient
): Map<string, string> {
  const userId = client.getUserId()
  return new Map(
    client.getRooms().flatMap(room => {
      const other = readDirectFromInvite(room, userId)
      return other === undefined ? [] : [[room.roomId, other] as const]
    })
  )
}

export function readDirectFromInvite(
  room: Room,
  userId: string | null
): string | undefined {
  const own: MatrixEvent | undefined =
    userId === null ? undefined : room.getMember(userId)?.events.member
  if (own?.getContent().membership !== 'join') return undefined
  const inviter = directInviter(own)
  if (inviter !== undefined && inviter !== userId) return inviter
  return room
    .getMembers()
    .find(
      member =>
        member.userId !== userId &&
        member.events.member !== undefined &&
        directInviter(member.events.member) === userId
    )?.userId
}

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
