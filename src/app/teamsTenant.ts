import {
  keepTenantHomeserver,
  readTenantHomeserver
} from '@/adapters/browser/teamsTabStorage'
import {
  fetchTenantHomeserver,
  type TenantHomeserver
} from '@/adapters/teams/HttpTeamsTenants'
import { fetchTeamsToken } from '@/adapters/teams/TeamsJsHost'
import { readText } from '@/domain/json'
import { readJwtClaims } from '@/domain/jwtClaims'

import { type AppConfig } from './config'
import { withTimeout } from './deadWorker'

// Teams may show its consent dialog meanwhile
const TEAMS_TOKEN_TIMEOUT_MS = 60_000
// The service takes a code back for ten minutes
const SIGN_IN_CODE_LIFE_MS = 9 * 60_000

interface TeamsPerson {
  token: string
  account: string
}

async function identifyPerson(): Promise<TeamsPerson | null> {
  try {
    const token = await withTimeout(
      fetchTeamsToken(),
      TEAMS_TOKEN_TIMEOUT_MS,
      'teams_timeout'
    )
    const claims = readJwtClaims(token)
    const tenantId = readText(claims, 'tid')
    const personId = readText(claims, 'oid')
    if (!tenantId || !personId) throw new Error('teams_token_unreadable')
    return { token, account: `${tenantId}/${personId}` }
  } catch (error) {
    console.warn('[teams] Teams did not say who opens the tab', error)
    return null
  }
}

async function findHomeserver(
  serviceUrl: string,
  { token, account }: TeamsPerson
): Promise<TenantHomeserver | null> {
  try {
    const found = await fetchTenantHomeserver(serviceUrl, token)
    keepTenantHomeserver(account, found?.homeserverUrl ?? null)
    return found
  } catch (error) {
    const homeserverUrl = readTenantHomeserver(account)
    if (homeserverUrl === null) throw error
    console.warn('[teams] the homeserver of the last start is used', error)
    return { homeserverUrl, signInCode: null }
  }
}

export async function findTeamsTenant(
  config: AppConfig,
  serviceUrl: string
): Promise<AppConfig> {
  const person = await identifyPerson()
  const askedAt = Date.now()
  const homeserver = person && (await findHomeserver(serviceUrl, person))
  const code = homeserver?.signInCode
  return {
    ...config,
    homeserverUrl: homeserver?.homeserverUrl ?? config.homeserverUrl,
    // Each homeserver has its own ids of identity providers
    ssoIdpId: undefined,
    teamsTenant: {
      account: person?.account ?? null,
      isServed: homeserver !== null,
      signInCode: code ? { value: code, askedAt } : null
    }
  }
}

export async function fetchSignInCode(
  { homeserverUrl, teamsTenant }: AppConfig,
  serviceUrl: string
): Promise<string> {
  const kept = teamsTenant?.signInCode
  if (kept && Date.now() - kept.askedAt < SIGN_IN_CODE_LIFE_MS) {
    return kept.value
  }
  const found = await fetchTenantHomeserver(serviceUrl, await fetchTeamsToken())
  // The login token of another homeserver must never reach this one
  if (!found?.signInCode || found.homeserverUrl !== homeserverUrl) {
    throw new Error('sign-in-rejected')
  }
  return found.signInCode
}
