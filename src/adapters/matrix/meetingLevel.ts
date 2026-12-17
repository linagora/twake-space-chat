import { MEETING_KEY } from '@/domain/extensions'
import { isRecord } from '@/domain/json'
import { MODERATOR_LEVEL } from '@/domain/roomManagement'

import { readPowerLevel } from './powerLevels'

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
