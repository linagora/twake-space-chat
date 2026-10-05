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

/**
 * The room is muted by the push rules of the user (`m.push_rules` account
 * data, which sliding sync brings): an override rule on the room id, as
 * clients write it today, or a room rule, as they used to.
 */
export function isRoomMuted(pushRules: unknown, roomId: string): boolean {
  if (!isRecord(pushRules) || !isRecord(pushRules.global)) return false
  const { override, room } = pushRules.global
  const overrides = Array.isArray(override) ? (override as PushRule[]) : []
  const rooms = Array.isArray(room) ? (room as PushRule[]) : []
  return (
    overrides.some(rule => targetsRoom(rule, roomId) && isSilent(rule)) ||
    rooms.some(rule => rule.rule_id === roomId && isSilent(rule))
  )
}
