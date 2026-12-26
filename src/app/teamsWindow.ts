import {
  answerSignIn,
  fetchAppId,
  openSignInWindow,
  refuseSignIn,
  startInTeams
} from '@/adapters/teams/TeamsJsHost'
import { ignoreExpected } from '@/domain/expected'
import { randomId } from '@/domain/randomId'

import { type AppConfig, loadConfig, readTeamsAppIds } from './config'
import { replacePage } from './navigatePage'
import { TEAMS_STATE_PREFIX } from './teamsTab'

const START_PATH = '/embed/teams-start'
const REFUSED = 'sign-in-rejected'

function isSignInServer(
  target: URL,
  { homeserverUrl, sso }: AppConfig
): boolean {
  const servers = [homeserverUrl, ...(sso ? [sso.url] : [])]
  return servers.some(server => new URL(server).origin === target.origin)
}

// Teams hands the answer of this window to the app that opened it: another app
// with our host in its valid domains would read the login token
async function isOpenedByAnotherApp(): Promise<boolean> {
  const ours = readTeamsAppIds(window)
  if (ours.length === 0) return false
  const appId = await fetchAppId()
  if (appId === null || ours.includes(appId.toLowerCase())) return false
  console.warn('[teams] another app opened the sign-in window:', appId)
  return true
}

async function goToSignIn(target: URL | null): Promise<void> {
  if (!target || !isSignInServer(target, await loadConfig())) {
    throw new Error(REFUSED)
  }
  replacePage(target.href)
}

async function relay({ href, pathname, searchParams }: URL): Promise<void> {
  if (await isOpenedByAnotherApp()) throw new Error(REFUSED)
  if (pathname === START_PATH) {
    await goToSignIn(URL.parse(searchParams.get('to') ?? ''))
  } else {
    await answerSignIn(href)
  }
}

export async function relayToTeams(): Promise<void> {
  try {
    await startInTeams()
  } catch (error) {
    ignoreExpected(error, 'outside Teams these pages lead to the chat')
    replacePage('/')
    return
  }
  try {
    await relay(new URL(window.location.href))
  } catch (error) {
    await refuseSignIn(error instanceof Error ? error.message : String(error))
  }
}

export async function openTeamsWindow(
  authorize: (state: string) => Promise<string> | string
): Promise<URL> {
  const state = TEAMS_STATE_PREFIX + randomId()
  const start = new URL(START_PATH, window.location.origin)
  start.searchParams.set('state', state)
  start.searchParams.set('to', await authorize(state))
  const callback = new URL(await openSignInWindow(start.href))
  if (callback.searchParams.get('state') !== state) throw new Error(REFUSED)
  return callback
}
