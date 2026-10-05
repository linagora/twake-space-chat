declare global {
  interface Window {
    HOMESERVER_URL?: string
    SSO_IDP_ID?: string
    POSTHOG_KEY?: string
    POSTHOG_HOST?: string
  }
}

export interface AppConfig {
  homeserverUrl: string
  /** The identity provider of the SSO of the homeserver (D12: `oidc-twake`). */
  ssoIdpId: string
  posthogKey: string | null
  posthogHost: string | null
}

/** Read at runtime from `/.env.js`, so one build runs everywhere. */
export function readConfig(source: Window = window): AppConfig {
  return {
    homeserverUrl: (
      source.HOMESERVER_URL ?? 'https://matrix.linagora.com'
    ).replace(/\/+$/, ''),
    ssoIdpId: source.SSO_IDP_ID ?? 'oidc-twake',
    posthogKey: source.POSTHOG_KEY ?? null,
    posthogHost: source.POSTHOG_HOST ?? null
  }
}
