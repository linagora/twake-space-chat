import {
  isMarkedTeamsTab,
  markTeamsTab
} from '@/adapters/browser/teamsTabStorage'

import { isTeamsTabEnabled } from './config'
import { withTimeout } from './deadWorker'
import { isEmbedded } from './embedSignIn'

const MARKER = 'teams'
export const TEAMS_TIMEOUT_MS = 5_000

function canBeTeamsTab(): boolean {
  if (!isTeamsTabEnabled(window) || isEmbedded()) return false
  // TeamsJS reaches a host that does not frame the page through this object
  return window.parent !== window || 'nativeInterface' in window
}

export function isTeamsTab(): boolean {
  return canBeTeamsTab() && isMarkedTeamsTab()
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
