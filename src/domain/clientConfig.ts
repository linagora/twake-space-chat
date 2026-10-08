import { isRecord, readBoolean, readText } from './json'

/**
 * The environment of the client: what is shown (name, links) and a few
 * switches. It is the `config.json` of twake-on-matrix, which ToM also serves
 * under `twake_chat`. Every field has a default, so a partial file works.
 */
export interface ClientConfig {
  applicationName: string
  welcomeMessage: string
  /** Homeserver the sign-in starts from. */
  homeserverUrl: string | null
  /** The homeserver of the Twake workplace of the user. */
  twakeWorkplaceHomeserverUrl: string | null
  privacyUrl: string | null
  registrationUrl: string | null
  supportUrl: string | null
  qrCodeDownloadUrl: string | null
  renderHtml: boolean
  hideRedactedEvents: boolean
  hideUnknownEvents: boolean
  /** The app grid of Twake Space is available. */
  appGridAvailable: boolean
  enableLogs: boolean
  /** Notifications with the tab closed (D22); needs the VAPID key. */
  webPushEnabled: boolean
  vapidPublicKey: string | null
  pushGatewayUrl: string | null
  pushAppId: string | null
}

const DEFAULT_APPLICATION_NAME = 'Twake Chat'

export function parseClientConfig(raw: unknown): ClientConfig {
  const config = isRecord(raw) ? raw : {}
  return {
    applicationName:
      readText(config, 'application_name') ?? DEFAULT_APPLICATION_NAME,
    welcomeMessage: readText(config, 'application_welcome_message') ?? '',
    homeserverUrl: readText(config, 'homeserver'),
    twakeWorkplaceHomeserverUrl: readText(config, 'twake_workplace_homeserver'),
    privacyUrl: readText(config, 'privacy_url'),
    registrationUrl: readText(config, 'registration_url'),
    supportUrl: readText(config, 'support_url'),
    qrCodeDownloadUrl: readText(config, 'qr_code_download_url'),
    renderHtml: readBoolean(config, 'render_html', true),
    hideRedactedEvents: readBoolean(config, 'hide_redacted_events', false),
    hideUnknownEvents: readBoolean(config, 'hide_unknown_events', true),
    appGridAvailable: readBoolean(
      config,
      'app_grid_dashboard_available',
      false
    ),
    enableLogs: readBoolean(config, 'enable_logs', false),
    webPushEnabled: readBoolean(config, 'web_push_enabled', false),
    vapidPublicKey: readText(config, 'vapid_public_key'),
    pushGatewayUrl: readText(config, 'push_gateway_url'),
    pushAppId: readText(config, 'push_app_id')
  }
}
