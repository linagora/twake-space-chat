import { parseClientConfig } from '@/domain/clientConfig'

import { fetchClientConfig, readConfig } from './config'

describe('readConfig', () => {
  it('takes the homeserver from the environment, else from config.json, else Linagora', () => {
    const fromFile = parseClientConfig({
      homeserver: 'https://matrix.twake.app/'
    })

    expect(
      readConfig({ HOMESERVER_URL: 'https://hs.test/' } as Window, fromFile)
        .homeserverUrl
    ).toBe('https://hs.test')
    expect(readConfig({} as Window, fromFile).homeserverUrl).toBe(
      'https://matrix.twake.app'
    )
    expect(readConfig({} as Window).homeserverUrl).toBe(
      'https://matrix.linagora.com'
    )
  })

  it('reads config.json next to the app, and lives without it', async () => {
    const served = await fetchClientConfig(() =>
      Promise.resolve(
        new Response(JSON.stringify({ homeserver: 'https://hs.test/' }))
      )
    )
    const missing = await fetchClientConfig(() =>
      Promise.resolve(new Response('', { status: 404 }))
    )
    const down = await fetchClientConfig(() => Promise.reject(new Error('no')))

    expect(served.homeserverUrl).toBe('https://hs.test/')
    expect(missing.homeserverUrl).toBe(null)
    expect(down.homeserverUrl).toBe(null)
  })

  it('turns web push on with the key of config.json, the gateway from the environment first', () => {
    const fromFile = parseClientConfig({
      web_push_enabled: true,
      vapid_public_key: 'BKey'
    })

    expect(readConfig({} as Window, fromFile).webPush).toEqual({
      vapidPublicKey: 'BKey',
      gatewayUrl: 'https://push.twake.app/_matrix/push/v1/notify',
      appId: 'app.twake.web.chat'
    })
    expect(
      readConfig(
        { PUSH_GATEWAY_URL: 'http://127.0.0.1:9/notify' } as Window,
        fromFile
      ).webPush?.gatewayUrl
    ).toBe('http://127.0.0.1:9/notify')
    // Off, or without a key: nothing to subscribe to
    expect(readConfig({} as Window).webPush).toBe(null)
    expect(
      readConfig({} as Window, parseClientConfig({ web_push_enabled: true }))
        .webPush
    ).toBe(null)
  })

  it('reads Twake Drive as a template and the SSO only with its client', () => {
    const config = readConfig({
      TWAKE_DRIVE_URL: 'https://{localpart}-drive.twake.app/',
      SSO_URL: 'https://sso.twake.app/',
      SSO_CLIENT_ID: 'twake-chat'
    } as Window)
    expect(config.twakeDriveUrl).toBe('https://{localpart}-drive.twake.app')
    expect(config.sso).toEqual({
      url: 'https://sso.twake.app',
      clientId: 'twake-chat'
    })
    expect(readConfig({ SSO_URL: 'https://sso.twake.app' } as Window).sso).toBe(
      null
    )
    expect(
      readConfig({ TWAKE_DRIVE_URL: 'javascript:alert(1)' } as Window)
        .twakeDriveUrl
    ).toBe(null)
  })

  it('sends tokens to https services only, http on the loopback (D210)', () => {
    const config = readConfig({
      ANALYTICS_URL: 'http://tom.twake.app',
      TWAKE_PROXY_URL: 'http://127.0.0.1:8000/',
      TWAKE_DRIVE_URL: 'http://drive.twake.app',
      SSO_URL: 'http://sso.twake.app',
      SSO_CLIENT_ID: 'twake-chat'
    } as Window)
    expect(config.analyticsUrl).toBe(null)
    expect(config.twakeProxyUrl).toBe('http://127.0.0.1:8000')
    expect(config.twakeDriveUrl).toBe(null)
    expect(config.sso).toBe(null)
  })

  it('reads Twake Mail as an http(s) URL only', () => {
    expect(
      readConfig({ TWAKE_MAIL_URL: 'https://mail.twake.app/' } as Window)
        .twakeMailUrl
    ).toBe('https://mail.twake.app')
    expect(readConfig({} as Window).twakeMailUrl).toBe(null)
    expect(
      readConfig({ TWAKE_MAIL_URL: 'javascript:alert(1)' } as Window)
        .twakeMailUrl
    ).toBe(null)
  })

  it('reads Twake Calendar as an http(s) URL only', () => {
    expect(
      readConfig({
        TWAKE_CALENDAR_URL: 'https://calendar.twake.app/'
      } as Window).twakeCalendarUrl
    ).toBe('https://calendar.twake.app')
    expect(readConfig({} as Window).twakeCalendarUrl).toBe(null)
    expect(
      readConfig({ TWAKE_CALENDAR_URL: 'javascript:alert(1)' } as Window)
        .twakeCalendarUrl
    ).toBe(null)
  })

  it('turns Sentry on with a DSN, and the feedback only with the flag', () => {
    const dsn = 'https://abc123@sentry.test/7'
    expect(readConfig({} as Window).sentry).toBe(null)
    expect(readConfig({ SENTRY_DSN: 'not a url' } as Window).sentry).toBe(null)
    expect(
      readConfig({ SENTRY_DSN: 'https://sentry.test/7' } as Window).sentry
    ).toBe(null)
    expect(readConfig({ SENTRY_DSN: dsn } as Window).sentry).toEqual({
      dsn,
      environment: 'production',
      isFeedbackEnabled: false
    })
    expect(
      readConfig({
        SENTRY_DSN: dsn,
        SENTRY_ENVIRONMENT: 'staging',
        SENTRY_FEEDBACK_ENABLED: 'true'
      } as Window).sentry
    ).toEqual({ dsn, environment: 'staging', isFeedbackEnabled: true })
    // Only « true » enables it
    expect(
      readConfig({ SENTRY_DSN: dsn, SENTRY_FEEDBACK_ENABLED: '1' } as Window)
        .sentry?.isFeedbackEnabled
    ).toBe(false)
    // The flag alone does nothing
    expect(
      readConfig({ SENTRY_FEEDBACK_ENABLED: 'true' } as Window).sentry
    ).toBe(null)
  })

  it('reads the creator of the platform as a Matrix user id', () => {
    expect(readConfig({} as Window).assistantCreatorId).toBe(null)
    expect(
      readConfig({
        ASSISTANT_CREATOR_USER_ID: ' @creator:twake.app '
      } as Window).assistantCreatorId
    ).toBe('@creator:twake.app')
  })

  it('says a creator of the platform that is no Matrix user id, and leaves it out', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)

    const config = readConfig({
      ASSISTANT_CREATOR_USER_ID: 'creator'
    } as Window)

    expect(config.assistantCreatorId).toBe(null)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]?.[0]).toContain('ASSISTANT_CREATOR_USER_ID')
    readConfig({ ASSISTANT_CREATOR_USER_ID: ' ' } as Window)
    readConfig({ ASSISTANT_CREATOR_USER_ID: '@creator:twake.app' } as Window)
    expect(warn).toHaveBeenCalledTimes(1)
  })
})
