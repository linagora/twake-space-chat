import {
  isMarkedTeamsTab,
  markTeamsTab
} from '@/adapters/browser/teamsTabStorage'

import { isTeamsTabEnabled } from './config'
import { withTimeout } from './deadWorker'
import { isEmbedded } from './embedSignIn'
import type * as TeamsPairing from './teamsPairing'

const MARKER = 'teams'
export const TEAMS_STATE_PREFIX = 'teams-'
export const TEAMS_TIMEOUT_MS = 5_000

function canBeTeamsTab(): boolean {
  if (!isTeamsTabEnabled(window) || isEmbedded()) return false
  // TeamsJS reaches a host that does not frame the page through this object
  return window.parent !== window || 'nativeInterface' in window
}

export function isTeamsTab(): boolean {
  return canBeTeamsTab() && isMarkedTeamsTab()
}

// The page of another application: no sign-in may navigate it
export function isHosted(): boolean {
  return isEmbedded() || isTeamsTab()
}

async function fetchRoomPath(): Promise<string | null> {
  const { fetchSubPageId } = await import('@/adapters/teams/TeamsJsHost')
  const roomId = await fetchSubPageId()
  return roomId?.startsWith('!') ? `/rooms/${encodeURIComponent(roomId)}` : null
}

export async function startTeamsTab(): Promise<void> {
  const url = new URL(window.location.href)
  const isOpenedByTeams = canBeTeamsTab() && url.searchParams.has(MARKER)
  if (isOpenedByTeams) markTeamsTab()
  if (!isTeamsTab()) return
  url.searchParams.delete(MARKER)
  try {
    const path = await withTimeout(
      fetchRoomPath(),
      TEAMS_TIMEOUT_MS,
      'teams_timeout'
    )
    if (isOpenedByTeams && path) url.pathname = path
  } catch (error) {
    console.warn('[teams] the chat starts without an answer of Teams', error)
  }
  window.history.replaceState(null, '', url)
}

export async function relayTeamsWindow(): Promise<boolean> {
  const state = new URLSearchParams(window.location.search).get('state')
  if (!isTeamsTabEnabled(window) || !state?.startsWith(TEAMS_STATE_PREFIX)) {
    return false
  }
  const { relayToTeams } = await import('./teamsWindow')
  await relayToTeams()
  return true
}

export async function signInInTeamsWindow(
  authorize: (state: string) => Promise<string> | string
): Promise<URL> {
  const { openTeamsWindow } = await import('./teamsWindow')
  return await openTeamsWindow(authorize)
}

export function signInWithTeams(
  ssoLoginUrl: (redirectUrl: string) => string
): Promise<URL> {
  const callback = `${window.location.origin}/embed/teams-callback`
  return signInInTeamsWindow(state => ssoLoginUrl(`${callback}?state=${state}`))
}

export function isTeamsWindowClosed(error: unknown): boolean {
  return error instanceof Error && error.message === 'CancelledByUser'
}

export async function pairWithTeams(
  ...account: Parameters<typeof TeamsPairing.pairAccount>
): Promise<void> {
  if (!isTeamsTab()) return
  try {
    const { pairAccount } = await import('./teamsPairing')
    await pairAccount(...account)
  } catch (error) {
    console.warn('[teams] not paired: the next start tries again', error)
  }
}

export async function unpairFromTeams(
  ...account: Parameters<typeof TeamsPairing.unpairAccount>
): Promise<void> {
  if (!isTeamsTab()) return
  try {
    const { unpairAccount } = await import('./teamsPairing')
    await unpairAccount(...account)
  } catch (error) {
    console.warn('[teams] the service keeps the pairing', error)
  }
}
