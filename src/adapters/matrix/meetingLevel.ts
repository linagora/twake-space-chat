import { MEETING_KEY } from '@/domain/extensions'
import { isRecord } from '@/domain/json'
import { MODERATOR_LEVEL } from '@/domain/roomManagement'

import { readPowerLevel } from './powerLevels'

/**
 * Some homeservers (ng) rewrite the power levels of every `createRoom`:
 * state_default 100, admins 80, members of a direct message 10, our `events`
 * dropped. `app.twake.chat.meeting` then needs 100, so an Admin cannot
 * associate a meeting and nobody can in a direct message. The levels with
 * the type opened to the moderators of a group room, or to every member of a
 * direct message (their `users_default`); null when nothing is to change:
 * the type is already named, or needs no more than that level.
 */
export function withMeetingLevel(
  levels: Record<string, unknown>,
  isDirect: boolean
): Record<string, unknown> | null {
  const events = isRecord(levels.events) ? levels.events : {}
  const target = isDirect
    ? readPowerLevel(levels, 'users_default')
    : MODERATOR_LEVEL
  const required =
    typeof levels.state_default === 'number' ? levels.state_default : 50
  if (MEETING_KEY in events || required <= target) return null
  return { ...levels, events: { ...events, [MEETING_KEY]: target } }
}
