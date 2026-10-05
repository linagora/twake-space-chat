import {
  type NotificationLevel,
  type NotificationSettings
} from '@/domain/notifications'

/** Marked as unread (spec v1.12), and its unstable name still sent by some clients. */
export const MARKED_UNREAD_TYPES = [
  'm.marked_unread',
  'com.famedly.marked_unread'
]

interface PushRule {
  rule_id?: unknown
  enabled?: unknown
  actions?: unknown
  conditions?: unknown
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** A rule that notifies nothing: no action, or the old `dont_notify`. */
function isSilent(rule: PushRule): boolean {
  return (
    rule.enabled !== false &&
    Array.isArray(rule.actions) &&
    rule.actions.every(action => action === 'dont_notify')
  )
}

function targetsRoom(rule: PushRule, roomId: string): boolean {
  return (
    Array.isArray(rule.conditions) &&
    rule.conditions.some(
      condition =>
        isRecord(condition) &&
        condition.kind === 'event_match' &&
        condition.key === 'room_id' &&
        condition.pattern === roomId
    )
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
 * account data, which sliding sync brings): a silent override rule on the
 * room says nothing at all, a silent room rule only mentions (they come
 * from override rules, evaluated first), no rule every message.
 */
export function readNotificationLevel(
  pushRules: unknown,
  roomId: string
): NotificationLevel {
  const { overrides, rooms } = rulesOf(pushRules)
  if (overrides.some(rule => targetsRoom(rule, roomId) && isSilent(rule))) {
    return 'none'
  }
  if (rooms.some(rule => rule.rule_id === roomId && isSilent(rule))) {
    return 'mentions'
  }
  return 'all'
}

/** The default rules of every message, plain and encrypted, per kind of room. */
export const DIRECT_RULES = [
  '.m.rule.room_one_to_one',
  '.m.rule.encrypted_room_one_to_one'
]
export const GROUP_RULES = ['.m.rule.message', '.m.rule.encrypted']

/** A kind of room notifies every message when its default rules notify. */
export function readNotificationSettings(
  pushRules: unknown
): NotificationSettings {
  const { underrides } = rulesOf(pushRules)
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
    groups: levelOf(GROUP_RULES)
  }
}
