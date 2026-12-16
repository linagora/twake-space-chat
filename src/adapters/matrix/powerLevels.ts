import { isRecord } from '@/domain/json'

/** A number field of `m.room.power_levels`, 0 when absent. */
export function readPowerLevel(
  powerLevels: Record<string, unknown>,
  key: string
): number {
  const value = powerLevels[key]
  return typeof value === 'number' ? value : 0
}

/**
 * Members may write `m.space.child` (D952): its own level, set and at most
 * `users_default`. No fallback to `events_default`, the spec uses
 * `state_default` for a state event.
 */
export function membersMayAddChannels(
  powerLevels: Record<string, unknown>
): boolean {
  const level = isRecord(powerLevels.events)
    ? powerLevels.events['m.space.child']
    : undefined
  return (
    typeof level === 'number' &&
    level <= readPowerLevel(powerLevels, 'users_default')
  )
}

/**
 * What it takes to send an event of `eventType`: rooms restrict events per
 * type or through the default level.
 */
export function readEventPowerLevel(
  powerLevels: Record<string, unknown>,
  eventType: string
): number {
  const level = isRecord(powerLevels.events)
    ? powerLevels.events[eventType]
    : undefined
  return typeof level === 'number'
    ? level
    : readPowerLevel(powerLevels, 'events_default')
}
