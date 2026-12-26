import { buildSsoLoginUrl } from '@/adapters/matrix/matrixLogin'
import { fetchSignInHomeserver } from '@/adapters/teams/HttpTeamsTenants'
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
import { TEAMS_STATE_PREFIX, teamsCallback } from './teamsTab'

const START_PATH = '/embed/teams-start'
const REFUSED = 'sign-in-rejected'

type Destination = { to: string } | { code: string }

function isSignInServer(
  target: URL,
  { homeserverUrl, homeserverServiceUrl, sso }: AppConfig
): boolean {
  const servers = [
    ...(homeserverServiceUrl === null ? [homeserverUrl] : []),
    ...(sso ? [sso.url] : [])
  ]
  return servers.some(server => new URL(server).origin === target.origin)
}

// Anyone may open this page with an address of their choice: without a named
// homeserver, only the service says which one a code of the tab stands for
async function findSignInPage(query: URLSearchParams): Promise<string> {
  const config = await loadConfig()
  const code = query.get('code')
  if (code !== null && config.homeserverServiceUrl !== null) {
    return buildSsoLoginUrl(
      await fetchSignInHomeserver(config.homeserverServiceUrl, code),
      teamsCallback(query.get('state') ?? '')
    )
  }
  const target = URL.parse(query.get('to') ?? '')
  if (!target || !isSignInServer(target, config)) throw new Error(REFUSED)
  return target.href
}

// Teams hands the answer of this window to the app that opened it: another app
// with our host in its valid domains would read the login token
async function refuseAnotherApp(): Promise<void> {
  const ours = readTeamsAppIds(window)
  if (ours.length === 0) return
  const appId = await fetchAppId()
  if (appId === null) throw new Error('teams-app-unnamed')
  if (!ours.includes(appId.toLowerCase())) {
    throw new Error(`teams-app-refused:${appId}`)
  }
}

async function relay({ href, pathname, searchParams }: URL): Promise<void> {
  await refuseAnotherApp()
  if (pathname === START_PATH) {
    replacePage(await findSignInPage(searchParams))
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
  choose: (state: string) => Promise<Destination> | Destination
): Promise<URL> {
  const state = TEAMS_STATE_PREFIX + randomId()
  const start = new URL(START_PATH, window.location.origin)
  const query = new URLSearchParams({ state, ...(await choose(state)) })
  start.search = query.toString()
  const callback = new URL(await openSignInWindow(start.href))
  if (callback.searchParams.get('state') !== state) throw new Error(REFUSED)
  return callback
}
