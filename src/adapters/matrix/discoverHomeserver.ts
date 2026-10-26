import { AutoDiscovery, AutoDiscoveryAction, createClient } from 'matrix-js-sdk'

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
}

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

async function answersVersions(baseUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl}/_matrix/client/versions`)
    if (!response.ok) return false
    const body = (await response.json()) as { versions?: unknown }
    return Array.isArray(body.versions)
  } catch {
    return false
  }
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
  const config = await AutoDiscovery.findClientConfig(server)
  const homeserver = config['m.homeserver']
  if (homeserver.state === AutoDiscoveryAction.SUCCESS && homeserver.base_url) {
    return homeserver.base_url
  }
  if (homeserver.state === AutoDiscoveryAction.FAIL_ERROR) {
    fail('homeserver_invalid')
  }
  const guess = server.includes('://') ? server : `https://${server}`
  if (await answersVersions(guess)) return guess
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
  const { flows } = await createClient({ baseUrl: homeserverUrl })
    .loginFlows()
    .catch(() => fail('homeserver_invalid'))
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
    hasPassword
  }
}
