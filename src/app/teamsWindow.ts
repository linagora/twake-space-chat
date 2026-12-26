import {
  answerSignIn,
  openSignInWindow,
  refuseSignIn,
  startInTeams
} from '@/adapters/teams/TeamsJsHost'
import { ignoreExpected } from '@/domain/expected'
import { randomId } from '@/domain/randomId'

import { type AppConfig, loadConfig } from './config'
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

async function goToSignIn(target: URL | null): Promise<void> {
  await startInTeams()
  if (target && isSignInServer(target, await loadConfig())) {
    replacePage(target.href)
  } else {
    await refuseSignIn(REFUSED)
  }
}

export async function relayToTeams(): Promise<void> {
  const { href, pathname, searchParams } = new URL(window.location.href)
  try {
    if (pathname === START_PATH) {
      await goToSignIn(URL.parse(searchParams.get('to') ?? ''))
    } else {
      await answerSignIn(href)
    }
  } catch (error) {
    ignoreExpected(error, 'outside Teams these pages lead to the chat')
    replacePage('/')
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
