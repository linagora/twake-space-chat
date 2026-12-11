import { type ClientConfig, parseClientConfig } from '@/domain/clientConfig'
import { DEFAULT_PUSH_APP_ID } from '@/domain/extensions'
import { parseMatrixUserId } from '@/domain/roomManagement'
import { isServiceUrl } from '@/domain/serviceUrl'
import { type WebPushConfig } from '@/domain/webPush'

declare global {
  interface Window {
    HOMESERVER_URL?: string
    SSO_IDP_ID?: string
    ANALYTICS_URL?: string
    PUSH_GATEWAY_URL?: string
    TWAKE_DRIVE_URL?: string
    TWAKE_PROXY_URL?: string
    TWAKE_MAIL_URL?: string
    /** Twake Calendar: « Schedule a meeting » of a room opens its form. */
    TWAKE_CALENDAR_URL?: string
    /** Twake Tasks: « Create a task » of a message opens its form. */
    TWAKE_TASKS_URL?: string
    /** API of Twake Calendar: « In a meeting until 15:00 » of a person. */
    TWAKE_CALENDAR_API_URL?: string
    /** Twake Docs: « Create a document » of a message, and its links open in Chat. */
    TWAKE_DOCS_URL?: string
    PUBLIC_PAGES_URL?: string
    SSO_URL?: string
    SSO_CLIENT_ID?: string
    SENTRY_DSN?: string
    SENTRY_ENVIRONMENT?: string
    SENTRY_FEEDBACK_ENABLED?: string
    SENTRY_TUNNEL?: string
    /** Calls (MatrixRTC, LiveKit): `false` turns them off. */
    CALLS_ENABLED?: string
    /** The Scribe (AI) of the stack of the workplace: `false` turns it off. */
    SCRIBE_ENABLED?: string
    ASSISTANT_CREATOR_USER_ID?: string
    /** The Release notes room (`!id:server` or `#alias:server`) « Reload » opens. */
    RELEASE_NOTES_ROOM?: string
    /**
     * The request of `/config.json` that public/preconnect.js sent before
     * the bundle ran (#1364); `loadConfig` takes it once.
     */
    twakeChatConfigRequest?: Promise<Response>
  }
}

export interface AppConfig {
  homeserverUrl: string
  /**
   * The identity provider of the SSO of the homeserver; unset, Synapse goes
   * to its only one (`oidc-twake` here, `oidc-twakechat` on the dev cluster).
   */
  ssoIdpId: string | undefined
  /** Overrides where the events go (default: ToM, D26). */
  analyticsUrl: string | null
  /** Notifications with the tab closed (D22); null when off or without key. */
  webPush: WebPushConfig | null
  /**
   * Twake Drive of the user (D36), a URI template: `{localpart}` is the part
   * of their e-mail before « @ ». Null: no Drive button.
   */
  twakeDriveUrl: string | null
  /** twake-common-proxy, which serves the GIFs (D63); null: no GIF button. */
  twakeProxyUrl: string | null
  /** Twake Mail, where « Send an e-mail » of a profile opens; null: none. */
  twakeMailUrl: string | null
  twakeCalendarUrl: string | null
  twakeTasksUrl: string | null
  twakeCalendarApiUrl: string | null
  twakeDocsUrl: string | null
  /**
   * The Release notes room of the deployment, an id or an alias with its
   * server, where « Reload » of the new version dialog lands; null: none.
   */
  releaseNotesRoom: string | null
  /** The service of the public pages of the Broadcasts (D90); null: no link. */
  publicPagesUrl: string | null
  /** The Twake SSO, for the services that want its token (Drive); null: none. */
  sso: { url: string; clientId: string } | null
  /**
   * Calls, on unless the deployment turns them off: then the screens offer no
   * call and never ring, even when the well-known names a LiveKit focus.
   */
  isCallsEnabled: boolean
  /**
   * The Scribe, on top of the stack of the workplace, on unless the deployment
   * turns it off: the Drive picker and the Mail composer stay without it.
   */
  isScribeEnabled: boolean
  /** Errors and user feedback in Sentry (D40); null without a DSN: no Sentry. */
  sentry: SentryConfig | null
  /** Help, from `support_url` of `config.json` (as Flutter); null: none. */
  supportUrl: string | null
  /**
   * The Matrix id of the creator of the platform: « Oui » / « Non » answer
   * its yes/no questions too. Null: only those of the assistant.
   */
  assistantCreatorId: string | null
}

export interface SentryConfig {
  dsn: string
  environment: string
  /**
   * A path of the own origin the reports go through (`/errors`, proxied by
   * nginx to the project of the DSN), or null: straight to the DSN host.
   * Content blockers drop requests to the Sentry host.
   */
  tunnel: string | null
  /** The floating « Feedback » button of the standalone shell. Off by default. */
  isFeedbackEnabled: boolean
}

/** The DSN (https://key@host/project), or null: Sentry stays off. */
function readSentryDsn(value: string | undefined): string | null {
  const dsn = readHttpsUrl(value?.trim())
  if (!dsn) return null
  const url = new URL(dsn)
  return url.username && url.pathname.length > 1 ? dsn : null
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

/** An http(s) URL without its trailing slashes, or null. */
function readBaseUrl(value: string | undefined): string | null {
  return readHttpsUrl(value)?.replace(/\/+$/, '') ?? null
}

/** A base URL that receives a token: https, or loopback http (D210). */
function readServiceUrl(value: string | undefined): string | null {
  return value && isServiceUrl(value) ? readBaseUrl(value) : null
}

/**
 * The creator of the platform (`@name:server`), or null. A value that is no
 * Matrix id is said in the console and left out: only the assistant asks.
 */
function readAssistantCreatorId(value: string | undefined): string | null {
  if (!value?.trim()) return null
  const userId = parseMatrixUserId(value)
  if (userId === null) {
    console.warn(
      '[config] ASSISTANT_CREATOR_USER_ID is not a Matrix user id (@name:server), left out:',
      value
    )
  }
  return userId
}

// A room id or an alias, with its server: `!notes:server`, `#notes:server`
const ROOM_ID_OR_ALIAS = /^[!#][^:\s]+:\S+$/

/** The Release notes room, trimmed, or null when it names no room. */
function readRoomIdOrAlias(value: string | undefined): string | null {
  const room = value?.trim() ?? ''
  return ROOM_ID_OR_ALIAS.test(room) ? room : null
}

const DEFAULT_HOMESERVER_URL = 'https://matrix.linagora.com'
// The Sygnal gateway of Twake, and the app it serves (as the Flutter web client)
const DEFAULT_PUSH_GATEWAY_URL = 'https://push.twake.app/_matrix/push/v1/notify'

export function readSentry(source: Window): SentryConfig | null {
  const dsn = readSentryDsn(source.SENTRY_DSN)
  if (!dsn) return null
  const environment = source.SENTRY_ENVIRONMENT?.trim() ?? ''
  return {
    dsn,
    environment: environment === '' ? 'production' : environment,
    tunnel: readSameOriginPath(source.SENTRY_TUNNEL),
    isFeedbackEnabled: source.SENTRY_FEEDBACK_ENABLED?.trim() === 'true'
  }
}

/** A path of the own origin (`/errors`), never another host (`//host`, `/\\host`). */
function readSameOriginPath(value: string | undefined): string | null {
  const path = value?.trim() ?? ''
  return /^\/(?![/\\])/.test(path) ? path : null
}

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
  const ssoUrl = readServiceUrl(source.SSO_URL)
  return {
    homeserverUrl: (
      source.HOMESERVER_URL ??
      clientConfig.homeserverUrl ??
      DEFAULT_HOMESERVER_URL
    ).replace(/\/+$/, ''),
    ssoIdpId: source.SSO_IDP_ID,
    analyticsUrl: readServiceUrl(source.ANALYTICS_URL),
    supportUrl: readHttpsUrl(clientConfig.supportUrl ?? undefined),
    // A template: its braces are not a URL yet
    twakeDriveUrl: isServiceUrl(source.TWAKE_DRIVE_URL ?? '')
      ? (source.TWAKE_DRIVE_URL ?? '').replace(/\/+$/, '')
      : null,
    twakeProxyUrl: readServiceUrl(source.TWAKE_PROXY_URL),
    twakeMailUrl: readBaseUrl(source.TWAKE_MAIL_URL),
    twakeCalendarUrl: readBaseUrl(source.TWAKE_CALENDAR_URL),
    twakeTasksUrl: readBaseUrl(source.TWAKE_TASKS_URL),
    twakeCalendarApiUrl: readBaseUrl(source.TWAKE_CALENDAR_API_URL),
    twakeDocsUrl: readBaseUrl(source.TWAKE_DOCS_URL),
    publicPagesUrl: readBaseUrl(source.PUBLIC_PAGES_URL),
    releaseNotesRoom: readRoomIdOrAlias(source.RELEASE_NOTES_ROOM),
    sso:
      ssoUrl && source.SSO_CLIENT_ID
        ? { url: ssoUrl, clientId: source.SSO_CLIENT_ID }
        : null,
    isCallsEnabled: source.CALLS_ENABLED?.trim() !== 'false',
    isScribeEnabled: source.SCRIBE_ENABLED?.trim() !== 'false',
    sentry: readSentry(source),
    assistantCreatorId: readAssistantCreatorId(
      source.ASSISTANT_CREATOR_USER_ID
    ),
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

/**
 * One id per build, also in `/version.json` (rsbuild.config.ts): a tab whose
 * id differs from the served one runs an older build (DECISION.md D594).
 */
export const BUILD_ID = process.env.BUILD_ID ?? 'dev'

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

/** How long the page waits for `/config.json` before it offers a retry (#1360). */
const CONFIG_TIMEOUT_MS = 10_000

/** Rejects when `signal` aborts. */
const whenAborted = (signal: AbortSignal): Promise<never> =>
  new Promise((_resolve, reject) => {
    signal.addEventListener(
      'abort',
      () => {
        reject(signal.reason as Error)
      },
      { once: true }
    )
  })

/**
 * A fetch of `/config.json` that takes the request public/preconnect.js
 * sent before the bundle (#1364), once, and asks again only when that one
 * failed or is not there; its own request aborts with `signal`.
 */
function takeEarlyRequest(signal: AbortSignal): typeof fetch {
  const early = window.twakeChatConfigRequest
  delete window.twakeChatConfigRequest
  return (input, init) => {
    const own = (): Promise<Response> => fetch(input, { ...init, signal })
    return early ? early.catch(own) : own()
  }
}

/**
 * The configuration of the page: `/.env.js` (on `window`) over
 * `/config.json`. A `/config.json` absent or broken is no config; one that
 * does not answer within `CONFIG_TIMEOUT_MS` throws, so that main.tsx shows
 * a retry instead of a blank page (#1360). Used by: main.tsx.
 */
export async function loadConfig(): Promise<AppConfig> {
  const signal = AbortSignal.timeout(CONFIG_TIMEOUT_MS)
  // The whole read, the body too, is bounded: the early request does not
  // take the signal, and a body may stall after its headers
  const clientConfig = await Promise.race([
    fetchClientConfig(takeEarlyRequest(signal)),
    whenAborted(signal)
  ])
  signal.throwIfAborted()
  return readConfig(window, clientConfig)
}
