import { parseClientConfig } from './clientConfig'

// The config.json of twake-on-matrix, without its push key
const TWAKE_ON_MATRIX = {
  app_grid_dashboard_available: true,
  application_name: 'Twake Chat',
  application_welcome_message: 'Welcome to Twake Chat!',
  default_homeserver: 'matrix.linagora.com',
  hide_redacted_events: false,
  hide_unknown_events: false,
  homeserver: 'https://matrix.linagora.com/',
  issue_id: '',
  platform: 'linagora',
  privacy_url: 'https://twake.app/en/privacy/',
  registration_url: 'https://sign-up.twake.app/',
  render_html: true,
  twake_workplace_homeserver: 'https://matrix.twake.app/',
  qr_code_download_url: 'https://sign-up.twake.app/download/chat',
  enable_logs: true,
  support_url: 'https://twake.app/support'
}

describe('parseClientConfig', () => {
  it('reads the config.json of twake-on-matrix', () => {
    expect(parseClientConfig(TWAKE_ON_MATRIX)).toEqual({
      applicationName: 'Twake Chat',
      welcomeMessage: 'Welcome to Twake Chat!',
      homeserverUrl: 'https://matrix.linagora.com/',
      twakeWorkplaceHomeserverUrl: 'https://matrix.twake.app/',
      privacyUrl: 'https://twake.app/en/privacy/',
      registrationUrl: 'https://sign-up.twake.app/',
      supportUrl: 'https://twake.app/support',
      qrCodeDownloadUrl: 'https://sign-up.twake.app/download/chat',
      renderHtml: true,
      hideRedactedEvents: false,
      hideUnknownEvents: false,
      appGridAvailable: true,
      enableLogs: true,
      webPushEnabled: false,
      vapidPublicKey: null,
      pushGatewayUrl: null,
      pushAppId: null
    })
  })

  it('reads the web push switch and its key', () => {
    expect(
      parseClientConfig({ web_push_enabled: true, vapid_public_key: 'BKey' })
    ).toMatchObject({ webPushEnabled: true, vapidPublicKey: 'BKey' })
  })

  it('works with an empty file, and with something that is not a file', () => {
    const defaults = parseClientConfig({})

    expect(defaults).toMatchObject({
      applicationName: 'Twake Chat',
      homeserverUrl: null,
      renderHtml: true,
      hideUnknownEvents: true,
      appGridAvailable: false
    })
    expect(parseClientConfig('nope')).toEqual(defaults)
    expect(parseClientConfig(null)).toEqual(defaults)
  })

  it('ignores a field of the wrong type and an empty string', () => {
    expect(
      parseClientConfig({ privacy_url: '', render_html: 'yes', homeserver: 3 })
    ).toMatchObject({ privacyUrl: null, renderHtml: true, homeserverUrl: null })
  })
})
