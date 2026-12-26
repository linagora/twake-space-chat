import { parseClientConfig } from '@/domain/clientConfig'

import {
  fetchClientConfig,
  isTeamsTabEnabled,
  readConfig,
  readTeamsAppIds
} from './config'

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

  it('reads the API of Twake Calendar as an http(s) URL only', () => {
    expect(
      readConfig({
        TWAKE_CALENDAR_API_URL: 'https://calendar-api.twake.app/'
      } as Window).twakeCalendarApiUrl
    ).toBe('https://calendar-api.twake.app')
    expect(readConfig({} as Window).twakeCalendarApiUrl).toBe(null)
    expect(
      readConfig({ TWAKE_CALENDAR_API_URL: 'javascript:alert(1)' } as Window)
        .twakeCalendarApiUrl
    ).toBe(null)
  })

  it('reads Twake Tasks as an http(s) URL only', () => {
    expect(
      readConfig({
        TWAKE_TASKS_URL: 'https://tasks.twake.app/'
      } as Window).twakeTasksUrl
    ).toBe('https://tasks.twake.app')
    expect(readConfig({} as Window).twakeTasksUrl).toBe(null)
    expect(
      readConfig({ TWAKE_TASKS_URL: 'javascript:alert(1)' } as Window)
        .twakeTasksUrl
    ).toBe(null)
  })

  describe('the Release notes room', () => {
    const roomOf = (value: string | undefined): string | null =>
      readConfig({ RELEASE_NOTES_ROOM: value } as Window).releaseNotesRoom

    it('is none when the deployment names none', () => {
      expect(readConfig({} as Window).releaseNotesRoom).toBe(null)
      expect(roomOf('')).toBe(null)
    })

    it('is a room id with its server', () => {
      expect(roomOf('!notes:twake.app')).toBe('!notes:twake.app')
    })

    it('is an alias with its server', () => {
      expect(roomOf('#release-notes:twake.app')).toBe(
        '#release-notes:twake.app'
      )
    })

    it('keeps the port of the server', () => {
      expect(roomOf('!notes:twake.app:8448')).toBe('!notes:twake.app:8448')
    })

    it('is none without a server part', () => {
      expect(roomOf('!notes')).toBe(null)
      expect(roomOf('#release-notes')).toBe(null)
      expect(roomOf('!notes:')).toBe(null)
    })

    it('is none for anything that is no room id nor alias', () => {
      expect(roomOf('release-notes')).toBe(null)
      expect(roomOf('@bob:twake.app')).toBe(null)
      expect(roomOf('javascript:alert(1)')).toBe(null)
      expect(roomOf('https://evil.test/rooms/!notes:twake.app')).toBe(null)
    })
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
      isFeedbackEnabled: false,
      tunnel: null
    })
    expect(
      readConfig({
        SENTRY_DSN: dsn,
        SENTRY_ENVIRONMENT: 'staging',
        SENTRY_FEEDBACK_ENABLED: 'true'
      } as Window).sentry
    ).toEqual({
      dsn,
      environment: 'staging',
      isFeedbackEnabled: true,
      tunnel: null
    })
    expect(
      readConfig({ SENTRY_DSN: dsn, SENTRY_FEEDBACK_ENABLED: '1' } as Window)
        .sentry?.isFeedbackEnabled
    ).toBe(false)
    expect(
      readConfig({ SENTRY_FEEDBACK_ENABLED: 'true' } as Window).sentry
    ).toBe(null)
  })

  it('sends the Sentry errors through SENTRY_TUNNEL, a path of the own origin', () => {
    const dsn = 'https://abc123@sentry.test/7'
    const tunnelOf = (value: string | undefined): string | null | undefined =>
      readConfig({ SENTRY_DSN: dsn, SENTRY_TUNNEL: value } as Window).sentry
        ?.tunnel

    expect(tunnelOf('/errors')).toBe('/errors')
    expect(tunnelOf(' /errors ')).toBe('/errors')
    expect(tunnelOf(undefined)).toBe(null)
    expect(tunnelOf('')).toBe(null)
    expect(tunnelOf('errors')).toBe(null)
    expect(tunnelOf('https://tunnel.test/errors')).toBe(null)
    expect(tunnelOf('//tunnel.test/errors')).toBe(null)
    expect(tunnelOf('/\\tunnel.test')).toBe(null)
  })

  it('keeps the calls and the Scribe on unless « false » turns them off', () => {
    expect(readConfig({} as Window)).toMatchObject({
      isCallsEnabled: true,
      isScribeEnabled: true
    })
    expect(
      readConfig({ CALLS_ENABLED: ' false', SCRIBE_ENABLED: 'false' } as Window)
    ).toMatchObject({ isCallsEnabled: false, isScribeEnabled: false })
    expect(
      readConfig({ CALLS_ENABLED: '0', SCRIBE_ENABLED: 'true' } as Window)
    ).toMatchObject({ isCallsEnabled: true, isScribeEnabled: true })
  })

  it('keeps the tab of Microsoft Teams off unless « true » turns it on', () => {
    const isEnabled = (value?: string): boolean =>
      isTeamsTabEnabled({ TEAMS_TAB_ENABLED: value } as Window)

    expect(isEnabled()).toBe(false)
    expect(isEnabled('')).toBe(false)
    expect(isEnabled('1')).toBe(false)
    expect(isEnabled(' true ')).toBe(true)
  })

  it('reads the ids of the Teams apps, whatever their case and spaces', () => {
    const idsOf = (value?: string): string[] =>
      readTeamsAppIds({ TEAMS_APP_IDS: value } as Window)

    expect(idsOf()).toEqual([])
    expect(idsOf('  ')).toEqual([])
    expect(idsOf(' 0000000A-0000 \n 0000000b-0000')).toEqual([
      '0000000a-0000',
      '0000000b-0000'
    ])
  })

  it('pairs the tab with an https service only (D210)', () => {
    const serviceOf = (value?: string): string | null =>
      readConfig({ TEAMS_NOTIFICATION_SERVICE_URL: value } as Window)
        .teamsNotificationServiceUrl

    expect(serviceOf()).toBe(null)
    expect(serviceOf('https://teams.test/')).toBe('https://teams.test')
    expect(serviceOf('http://teams.test')).toBe(null)
  })

  it('asks that service for the homeserver only when no setting names one', () => {
    const askedOf = (source: Partial<Window>, file: unknown): string | null =>
      readConfig(source as Window, parseClientConfig(file)).homeserverServiceUrl
    const service = { TEAMS_NOTIFICATION_SERVICE_URL: 'https://teams.test' }
    const homeserver = 'https://hs.test'

    expect(askedOf(service, {})).toBe('https://teams.test')
    expect(askedOf({ ...service, HOMESERVER_URL: homeserver }, {})).toBe(null)
    expect(askedOf(service, { homeserver })).toBe(null)
    expect(askedOf({}, {})).toBe(null)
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
