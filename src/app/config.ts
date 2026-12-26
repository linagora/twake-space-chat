import { type ClientConfig, parseClientConfig } from '@/domain/clientConfig'
import { DEFAULT_PUSH_APP_ID } from '@/domain/extensions'
import { parseMatrixUserId } from '@/domain/roomManagement'
import { isServiceUrl } from '@/domain/serviceUrl'
import { type TeamsTenant } from '@/domain/teamsTenant'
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
    TWAKE_CALENDAR_URL?: string
    TWAKE_TASKS_URL?: string
    TWAKE_CALENDAR_API_URL?: string
    PUBLIC_PAGES_URL?: string
    SSO_URL?: string
    SSO_CLIENT_ID?: string
    SENTRY_DSN?: string
    SENTRY_ENVIRONMENT?: string
    SENTRY_FEEDBACK_ENABLED?: string
    SENTRY_TUNNEL?: string
    CALLS_ENABLED?: string
    SCRIBE_ENABLED?: string
    ASSISTANT_CREATOR_USER_ID?: string
    RELEASE_NOTES_ROOM?: string
    TEAMS_TAB_ENABLED?: string
    TEAMS_APP_IDS?: string
    TEAMS_NOTIFICATION_SERVICE_URL?: string
    twakeChatConfigRequest?: Promise<Response>
  }
}

export interface AppConfig {
  homeserverUrl: string
  ssoIdpId: string | undefined
  analyticsUrl: string | null
  webPush: WebPushConfig | null
  twakeDriveUrl: string | null
  twakeProxyUrl: string | null
  twakeMailUrl: string | null
  twakeCalendarUrl: string | null
  twakeTasksUrl: string | null
  twakeCalendarApiUrl: string | null
  releaseNotesRoom: string | null
  publicPagesUrl: string | null
  sso: { url: string; clientId: string } | null
  isCallsEnabled: boolean
  isScribeEnabled: boolean
  sentry: SentryConfig | null
  supportUrl: string | null
  assistantCreatorId: string | null
  teamsNotificationServiceUrl: string | null
  // Where the tab of Teams asks for its homeserver, when no setting names one
  homeserverServiceUrl: string | null
  teamsTenant: TeamsTenant | null
}

export interface SentryConfig {
  dsn: string
  environment: string
  tunnel: string | null
  isFeedbackEnabled: boolean
}

function readSentryDsn(value: string | undefined): string | null {
  const dsn = readHttpsUrl(value?.trim())
  if (!dsn) return null
  const url = new URL(dsn)
  return url.username && url.pathname.length > 1 ? dsn : null
}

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

function readBaseUrl(value: string | undefined): string | null {
  return readHttpsUrl(value)?.replace(/\/+$/, '') ?? null
}

function readServiceUrl(value: string | undefined): string | null {
  return value && isServiceUrl(value) ? readBaseUrl(value) : null
}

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

const ROOM_ID_OR_ALIAS = /^[!#][^:\s]+:\S+$/

function readRoomIdOrAlias(value: string | undefined): string | null {
  const room = value?.trim() ?? ''
  return ROOM_ID_OR_ALIAS.test(room) ? room : null
}

const DEFAULT_HOMESERVER_URL = 'https://matrix.linagora.com'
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

function readSameOriginPath(value: string | undefined): string | null {
  const path = value?.trim() ?? ''
  return /^\/(?![/\\])/.test(path) ? path : null
}

export function isTeamsTabEnabled(source: Window): boolean {
  return source.TEAMS_TAB_ENABLED?.trim() === 'true'
}

export function readTeamsAppIds(source: Window): string[] {
  return source.TEAMS_APP_IDS?.toLowerCase().match(/\S+/g) ?? []
}

export function readConfig(
  source: Window = window,
  clientConfig: ClientConfig = parseClientConfig(null)
): AppConfig {
  const ssoUrl = readServiceUrl(source.SSO_URL)
  const namedHomeserver = source.HOMESERVER_URL ?? clientConfig.homeserverUrl
  const teamsServiceUrl = readServiceUrl(source.TEAMS_NOTIFICATION_SERVICE_URL)
  return {
    homeserverUrl: (namedHomeserver ?? DEFAULT_HOMESERVER_URL).replace(
      /\/+$/,
      ''
    ),
    ssoIdpId: source.SSO_IDP_ID,
    analyticsUrl: readServiceUrl(source.ANALYTICS_URL),
    supportUrl: readHttpsUrl(clientConfig.supportUrl ?? undefined),
    twakeDriveUrl: isServiceUrl(source.TWAKE_DRIVE_URL ?? '')
      ? (source.TWAKE_DRIVE_URL ?? '').replace(/\/+$/, '')
      : null,
    twakeProxyUrl: readServiceUrl(source.TWAKE_PROXY_URL),
    twakeMailUrl: readBaseUrl(source.TWAKE_MAIL_URL),
    twakeCalendarUrl: readBaseUrl(source.TWAKE_CALENDAR_URL),
    twakeTasksUrl: readBaseUrl(source.TWAKE_TASKS_URL),
    twakeCalendarApiUrl: readBaseUrl(source.TWAKE_CALENDAR_API_URL),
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
    teamsNotificationServiceUrl: teamsServiceUrl,
    homeserverServiceUrl: namedHomeserver === null ? teamsServiceUrl : null,
    teamsTenant: null,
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

export const APP_VERSION = process.env.APP_VERSION ?? 'dev'

export const BUILD_ID = process.env.BUILD_ID ?? 'dev'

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

const CONFIG_TIMEOUT_MS = 10_000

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

function takeEarlyRequest(signal: AbortSignal): typeof fetch {
  const early = window.twakeChatConfigRequest
  delete window.twakeChatConfigRequest
  return (input, init) => {
    const own = (): Promise<Response> => fetch(input, { ...init, signal })
    return early ? early.catch(own) : own()
  }
}

export async function loadConfig(): Promise<AppConfig> {
  const signal = AbortSignal.timeout(CONFIG_TIMEOUT_MS)
  const clientConfig = await Promise.race([
    fetchClientConfig(takeEarlyRequest(signal)),
    whenAborted(signal)
  ])
  signal.throwIfAborted()
  return readConfig(window, clientConfig)
}
