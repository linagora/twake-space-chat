import { type ClientConfig, parseClientConfig } from '@/domain/clientConfig'

declare global {
  interface Window {
    HOMESERVER_URL?: string
    SSO_IDP_ID?: string
    ANALYTICS_URL?: string
    TWAKE_SPACE_URL?: string
  }
}

export interface AppConfig {
  homeserverUrl: string
  /** The identity provider of the SSO of the homeserver (D12: `oidc-twake`). */
  ssoIdpId: string
  /** Overrides where the events go (default: ToM, D26). */
  analyticsUrl: string | null
  /** Twake Space, which links to Chat (D15): the way back; null alone. */
  twakeSpaceUrl: string | null
}

/** An http(s) URL, or null: a link of the page never runs a script. */
function readHttpsUrl(value: string | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.toString()
      : null
  } catch {
    return null
  }
}

const DEFAULT_HOMESERVER_URL = 'https://matrix.linagora.com'

/**
 * Read at runtime, so one build runs everywhere: the environment of the
 * container (`/.env.js`) first, then the `config.json` of twake-on-matrix
 * served next to the app (the one the infrastructure mounts, as for the
 * Flutter client), then the defaults.
 */
export function readConfig(
  source: Window = window,
  clientConfig: ClientConfig = parseClientConfig(null)
): AppConfig {
  return {
    homeserverUrl: (
      source.HOMESERVER_URL ??
      clientConfig.homeserverUrl ??
      DEFAULT_HOMESERVER_URL
    ).replace(/\/+$/, ''),
    ssoIdpId: source.SSO_IDP_ID ?? 'oidc-twake',
    analyticsUrl:
      readHttpsUrl(source.ANALYTICS_URL)?.replace(/\/+$/, '') ?? null,
    twakeSpaceUrl: readHttpsUrl(source.TWAKE_SPACE_URL)
  }
}

/** Injected by the build (rsbuild.config.ts); `dev` in tests. */
export const APP_VERSION = process.env.APP_VERSION ?? 'dev'

/** `/config.json` next to the app; an absent or broken file is no config. */
export async function fetchClientConfig(
  fetchFn: typeof fetch = fetch
): Promise<ClientConfig> {
  try {
    const response = await fetchFn('/config.json', { cache: 'no-store' })
    return parseClientConfig(response.ok ? await response.json() : null)
  } catch {
    return parseClientConfig(null)
  }
}

export async function loadConfig(): Promise<AppConfig> {
  return readConfig(window, await fetchClientConfig())
}
