import { ignoreExpected } from '@/domain/expected'
import { STORAGE_KEYS } from '@/domain/extensions'

export function markTeamsTab(): void {
  try {
    sessionStorage.setItem(STORAGE_KEYS.teamsTab, '1')
  } catch (error) {
    ignoreExpected(error, 'without storage the chat keeps no session either')
  }
}

export function isMarkedTeamsTab(): boolean {
  try {
    return sessionStorage.getItem(STORAGE_KEYS.teamsTab) !== null
  } catch (error) {
    ignoreExpected(error, 'blocked storage reads as no mark')
    return false
  }
}

export function teamsPusherKey(accountKey: string): string {
  return STORAGE_KEYS.teamsPusher + accountKey
}

export function clearTeamsPusher(accountKey: string): void {
  localStorage.removeItem(teamsPusherKey(accountKey))
}
