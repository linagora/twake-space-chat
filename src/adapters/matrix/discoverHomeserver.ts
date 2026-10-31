// The SDK is loaded by `import()` where a discovery runs: it stays out of
// the first bundle of the page.

/** An identity provider of the SSO of a homeserver. */
export interface IdentityProvider {
  id: string
  name: string
}

/** How an account of a homeserver signs in, as its `/login` lists it. */
export interface LoginChoices {
  homeserverUrl: string
  /** The server the user named, shown beside the buttons: a well-known may point elsewhere. */
  serverName: string
  /** The user id the user typed, to fill the password form; null without one. */
  user: string | null
  /** `m.login.sso`; its providers, none when the homeserver names none. */
  sso: { identityProviders: IdentityProvider[] } | null
  /** `m.login.password` */
  hasPassword: boolean
  /** Non-blocking: what `/versions` lacks, for the sign-in screen to show. */
  warnings: VersionWarning[]
}

/** What a homeserver does not announce in `/versions`; the app still tries. */
export type VersionWarning = 'no_authenticated_media' | 'no_sliding_sync'

/** Why a homeserver cannot be signed in to. */
export type DiscoveryError =
  | 'homeserver_not_found'
  | 'homeserver_invalid'
  | 'insecure_homeserver'
  | 'no_supported_login'

function fail(error: DiscoveryError): never {
  throw new Error(error)
}

/** A server name, an address, or a user id (`@alice:example.org`). */
function parse(input: string): { server: string; user: string | null } {
  const text = input.trim()
  if (text.startsWith('@') && text.includes(':')) {
    return { server: text.slice(text.indexOf(':') + 1), user: text }
  }
  return { server: text.replace(/\/+$/, ''), user: null }
}

// A server that never answers must not hold the dialog for ever
const REQUEST_TIMEOUT_MS = 10_000

interface Versions {
  versions: string[]
  unstable_features?: Record<string, unknown>
}

async function fetchVersions(baseUrl: string): Promise<Versions | null> {
  try {
    const response = await fetch(`${baseUrl}/_matrix/client/versions`, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
    if (!response.ok) return null
    const body = (await response.json()) as Partial<Versions>
    return Array.isArray(body.versions) ? (body as Versions) : null
  } catch {
    return null
  }
}

/** Whether `v1.11` (authenticated media) or later is among the versions. */
function atLeast111(versions: string[]): boolean {
  return versions.some(version => {
    const [major = 0, minor = 0] = version.slice(1).split('.').map(Number)
    return major > 1 || (major === 1 && minor >= 11)
  })
}

/**
 * Why the app may not work well on this server, as its `/versions` says.
 * Only a warning: a newer Synapse may drop the unstable flag once MSC4186 is
 * in the spec. Nothing when the server does not answer.
 */
async function findLacks(baseUrl: string): Promise<VersionWarning[]> {
  const body = await fetchVersions(baseUrl)
  if (!body) return []
  const lacks: VersionWarning[] = []
  if (!atLeast111(body.versions)) lacks.push('no_authenticated_media')
  if (body.unstable_features?.['org.matrix.simplified_msc3575'] !== true) {
    lacks.push('no_sliding_sync')
  }
  if (lacks.length > 0) console.warn('Homeserver lacks', lacks, baseUrl)
  return lacks
}

/**
 * The homeserver of a server name, as the spec finds it (Client-Server API,
 * « Server Discovery »): its `/.well-known/matrix/client`, checked by
 * `/versions`. A well-known that names something else than a homeserver
 * (FAIL_ERROR) stops there. Without a usable well-known (IGNORE, which the
 * SDK says PROMPT, and FAIL_PROMPT), the spec asks the user for the
 * homeserver: the server name they typed is tried as one.
 */
async function findHomeserver(server: string): Promise<string> {
  const { AutoDiscovery, AutoDiscoveryAction } = await import('matrix-js-sdk')
  const config = await AutoDiscovery.findClientConfig(server)
  const homeserver = config['m.homeserver']
  if (homeserver.state === AutoDiscoveryAction.SUCCESS && homeserver.base_url) {
    return homeserver.base_url
  }
  if (homeserver.state === AutoDiscoveryAction.FAIL_ERROR) {
    fail('homeserver_invalid')
  }
  const guess = server.includes('://') ? server : `https://${server}`
  if (await fetchVersions(guess)) return guess
  fail('homeserver_not_found')
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

/** Where an account of `input` signs in, and how. */
export async function discoverLogin(input: string): Promise<LoginChoices> {
  const { server, user } = parse(input)
  if (server === '') fail('homeserver_not_found')
  const homeserverUrl = await findHomeserver(server)
  // A password or a token in the clear: only on this machine
  const { protocol, hostname } = new URL(homeserverUrl)
  if (protocol !== 'https:' && !LOOPBACK.has(hostname)) {
    fail('insecure_homeserver')
  }
  const { createClient } = await import('matrix-js-sdk')
  let timer: ReturnType<typeof setTimeout> | undefined
  const { flows } = await Promise.race([
    createClient({ baseUrl: homeserverUrl }).loginFlows(),
    new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error('timeout'))
      }, REQUEST_TIMEOUT_MS)
    })
  ])
    .catch(() => fail('homeserver_invalid'))
    .finally(() => {
      clearTimeout(timer)
    })
  const ssoFlow = flows.find(flow => flow.type === 'm.login.sso')
  const sso =
    ssoFlow && 'identity_providers' in ssoFlow
      ? {
          identityProviders: (ssoFlow.identity_providers ?? []).map(
            provider => ({ id: provider.id, name: provider.name })
          )
        }
      : ssoFlow
        ? { identityProviders: [] }
        : null
  const hasPassword = flows.some(flow => flow.type === 'm.login.password')
  if (!sso && !hasPassword) fail('no_supported_login')
  return {
    homeserverUrl,
    serverName: server.replace(/^https?:\/\//, ''),
    user,
    sso,
    hasPassword,
    warnings: await findLacks(homeserverUrl)
  }
}

/** Two spellings of one homeserver URL: a well-known may end it with a slash. */
export function sameHomeserver(a: string, b: string): boolean {
  return a.replace(/\/+$/, '') === b.replace(/\/+$/, '')
}

/**
 * Whether `userId` is an account of `homeserverUrl`: its server name is
 * that server, or its well-known points there. A homeserver answers the
 * user id of a sign-in itself; one that names an account of another server
 * would take its place in this browser.
 */
export async function servesUser(
  homeserverUrl: string,
  userId: string
): Promise<boolean> {
  const server = userId.slice(userId.indexOf(':') + 1)
  if (!userId.startsWith('@') || server === '' || !userId.includes(':')) {
    return false
  }
  const { host, hostname } = new URL(homeserverUrl)
  if (host === server) return true
  // A stack on this machine names its server as it likes
  if (LOOPBACK.has(hostname) && LOOPBACK.has(server.split(':')[0] ?? '')) {
    return true
  }
  try {
    return sameHomeserver(await findHomeserver(server), homeserverUrl)
  } catch {
    return false
  }
}
