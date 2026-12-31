import {
  markTeamsTab,
  readTeamsTabMark
} from '@/adapters/browser/teamsTabStorage'
import { type TeamsTenant } from '@/domain/teamsTenant'

import { type AppConfig, isTeamsTabEnabled } from './config'
import { withTimeout } from './deadWorker'
import { isEmbedded } from './embedSignIn'
import { findPreferredLanguage, type SupportedLanguage } from './languages'
import type * as TeamsPairing from './teamsPairing'

const MARKER = 'teams'
export const TEAMS_STATE_PREFIX = 'teams-'
export const TEAMS_TIMEOUT_MS = 5_000

// The address finds a homeserver by the tenant of Teams, so a browser has none
const OUTSIDE_TEAMS: TeamsTenant = {
  account: null,
  isServed: false,
  signInCode: null
}

function canBeTeamsTab(): boolean {
  if (!isTeamsTabEnabled(window) || isEmbedded()) return false
  // TeamsJS reaches a host that does not frame the page through this object
  return window.parent !== window || 'nativeInterface' in window
}

export function isTeamsTab(): boolean {
  return canBeTeamsTab() && readTeamsTabMark() !== null
}

// The page of another application: no sign-in may navigate it
export function isHosted(): boolean {
  return isEmbedded() || isTeamsTab()
}

export function findHostLanguage(): SupportedLanguage {
  const mark = isTeamsTab() ? readTeamsTabMark() : null
  return findPreferredLanguage(mark ?? navigator.language)
}

export function teamsCallback(state: string): string {
  const url = new URL('/embed/teams-callback', window.location.origin)
  url.searchParams.set('state', state)
  return url.href
}

async function readOpening(): Promise<string | null> {
  const { fetchOpening } = await import('@/adapters/teams/TeamsJsHost')
  const { subPageId, language } = await fetchOpening()
  markTeamsTab(language)
  return subPageId?.startsWith('!')
    ? `/rooms/${encodeURIComponent(subPageId)}`
    : null
}

export async function startTeamsTab(): Promise<void> {
  const url = new URL(window.location.href)
  const isOpenedByTeams = canBeTeamsTab() && url.searchParams.has(MARKER)
  if (isOpenedByTeams && !isTeamsTab()) markTeamsTab()
  if (!isTeamsTab()) return
  url.searchParams.delete(MARKER)
  try {
    const path = await withTimeout(
      readOpening(),
      TEAMS_TIMEOUT_MS,
      'teams_timeout'
    )
    if (isOpenedByTeams && path) url.pathname = path
  } catch (error) {
    console.warn('[teams] no answer', error)
  }
  window.history.replaceState(null, '', url)
}

export async function withTeamsTenant(config: AppConfig): Promise<AppConfig> {
  const serviceUrl = config.homeserverServiceUrl
  if (serviceUrl === null) return config
  if (!isTeamsTab()) return { ...config, teamsTenant: OUTSIDE_TEAMS }
  const { findTeamsTenant } = await import('./teamsTenant')
  return await findTeamsTenant(config, serviceUrl)
}

export async function finishBeforeTeamsCloses(
  finish: () => Promise<void>
): Promise<void> {
  try {
    const { beforeTeamsCloses } = await import('@/adapters/teams/TeamsJsHost')
    await beforeTeamsCloses(finish)
  } catch (error) {
    console.warn('[teams] the tab may close too early', error)
  }
}

export async function stayAboveTeamsKeyboard(): Promise<void> {
  try {
    const { keepPageAboveKeyboard } = await import('./teamsKeyboard')
    keepPageAboveKeyboard()
  } catch (error) {
    console.warn('[teams] the keyboard of iOS moves the page', error)
  }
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
  return await openTeamsWindow(async state => ({ to: await authorize(state) }))
}

export async function signInWithTeams(
  config: AppConfig,
  ssoLoginUrl: (redirectUrl: string) => string
): Promise<URL> {
  const serviceUrl = config.homeserverServiceUrl
  if (serviceUrl === null) {
    return await signInInTeamsWindow(state => ssoLoginUrl(teamsCallback(state)))
  }
  const { fetchSignInCode } = await import('./teamsTenant')
  const code = await fetchSignInCode(config, serviceUrl)
  const { openTeamsWindow } = await import('./teamsWindow')
  return await openTeamsWindow(() => ({ code }))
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
    console.warn('[teams] not paired', error)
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
