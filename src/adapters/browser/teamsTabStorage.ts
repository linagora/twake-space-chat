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

export function keepTeamsLanguage(language: string | null): void {
  try {
    if (language === null) sessionStorage.removeItem(STORAGE_KEYS.teamsLanguage)
    else sessionStorage.setItem(STORAGE_KEYS.teamsLanguage, language)
  } catch (error) {
    ignoreExpected(error, 'without storage the tab speaks as the browser')
  }
}

export function readTeamsLanguage(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEYS.teamsLanguage)
  } catch (error) {
    ignoreExpected(error, 'blocked storage reads as no language')
    return null
  }
}

export function readTenantHomeserver(teamsAccount: string): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.teamsHomeserver + teamsAccount)
  } catch (error) {
    ignoreExpected(error, 'blocked storage reads as no homeserver')
    return null
  }
}

export function keepTenantHomeserver(
  teamsAccount: string,
  homeserverUrl: string | null
): void {
  const key = STORAGE_KEYS.teamsHomeserver + teamsAccount
  try {
    if (homeserverUrl === null) localStorage.removeItem(key)
    else localStorage.setItem(key, homeserverUrl)
  } catch (error) {
    ignoreExpected(error, 'without storage every start needs the service')
  }
}
