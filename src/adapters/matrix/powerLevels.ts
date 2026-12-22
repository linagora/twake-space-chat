import { isRecord } from '@/domain/json'

export function readPowerLevel(
  powerLevels: Record<string, unknown>,
  key: string
): number {
  const value = powerLevels[key]
  return typeof value === 'number' ? value : 0
}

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
