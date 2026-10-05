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

/** Read at runtime from `/.env.js`, so one build runs everywhere. */
export function readConfig(source: Window = window): AppConfig {
  return {
    homeserverUrl: (
      source.HOMESERVER_URL ?? 'https://matrix.linagora.com'
    ).replace(/\/+$/, ''),
    ssoIdpId: source.SSO_IDP_ID ?? 'oidc-twake',
    analyticsUrl:
      readHttpsUrl(source.ANALYTICS_URL)?.replace(/\/+$/, '') ?? null,
    twakeSpaceUrl: readHttpsUrl(source.TWAKE_SPACE_URL)
  }
}

/** Injected by the build (rsbuild.config.ts); `dev` in tests. */
export const APP_VERSION = process.env.APP_VERSION ?? 'dev'
