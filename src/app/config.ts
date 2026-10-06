import { type ClientConfig, parseClientConfig } from '@/domain/clientConfig'
import { type WebPushConfig } from '@/domain/webPush'

declare global {
  interface Window {
    HOMESERVER_URL?: string
    SSO_IDP_ID?: string
    ANALYTICS_URL?: string
    TWAKE_SPACE_URL?: string
    PUSH_GATEWAY_URL?: string
    TWAKE_DRIVE_URL?: string
    SSO_URL?: string
    SSO_CLIENT_ID?: string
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
  /** Notifications with the tab closed (D22); null when off or without key. */
  webPush: WebPushConfig | null
  /**
   * Twake Drive of the user (D36), a URI template: `{localpart}` is the part
   * of their e-mail before « @ ». Null: no Drive button.
   */
  twakeDriveUrl: string | null
  /** The Twake SSO, for the services that want its token (Drive); null: none. */
  sso: { url: string; clientId: string } | null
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
// The Sygnal gateway of Twake, and the app it serves (as the Flutter web client)
const DEFAULT_PUSH_GATEWAY_URL = 'https://push.twake.app/_matrix/push/v1/notify'
const DEFAULT_PUSH_APP_ID = 'app.twake.web.chat'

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
    twakeSpaceUrl: readHttpsUrl(source.TWAKE_SPACE_URL),
    // A template: its braces are not a URL yet
    twakeDriveUrl: /^https?:\/\//.test(source.TWAKE_DRIVE_URL ?? '')
      ? (source.TWAKE_DRIVE_URL ?? '').replace(/\/+$/, '')
      : null,
    sso:
      readHttpsUrl(source.SSO_URL) && source.SSO_CLIENT_ID
        ? {
            url: (readHttpsUrl(source.SSO_URL) ?? '').replace(/\/+$/, ''),
            clientId: source.SSO_CLIENT_ID
          }
        : null,
    webPush:
      clientConfig.webPushEnabled && clientConfig.vapidPublicKey
        ? {
            vapidPublicKey: clientConfig.vapidPublicKey,
            gatewayUrl:
              readHttpsUrl(source.PUSH_GATEWAY_URL) ??
              readHttpsUrl(clientConfig.pushGatewayUrl ?? undefined) ??
              DEFAULT_PUSH_GATEWAY_URL,
            appId: clientConfig.pushAppId ?? DEFAULT_PUSH_APP_ID
          }
        : null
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
