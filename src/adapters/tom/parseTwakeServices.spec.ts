import {
  type CommonSettings,
  commonSettingsUrlFor
} from '@/domain/twakeServices'

import { parseSharedTheme, parseTwakeServices } from './parseTwakeServices'

// The public well-known of matrix.twake.app, as read on 2026-10-05
const TWAKE_APP = {
  'm.homeserver': { base_url: 'https://matrix.twake.app/' },
  'm.identity_server': { base_url: 'https://tom.twake.app/' },
  't.server': { base_url: 'https://tom.twake.app/', server_name: 'twake.app' },
  'm.federated_identity_services': { base_urls: ['https://fed.twake.app/'] },
  'app.twake.chat': {
    common_settings: { application_name: 'settings', enabled: true },
    enable_invitations: true,
    matrix_profile_updates_allowed: false,
    support_contact: '@support:twake.app'
  },
  'm.authentication': { issuer: 'https://sign-up.twake.app/' },
  'org.matrix.msc4143.rtc_foci': [
    { livekit_base_url: 'https://meet.twake.app/', type: 'livekit' }
  ]
}

describe('parseTwakeServices', () => {
  it('reads every Twake service of a production well-known', () => {
    expect(parseTwakeServices(TWAKE_APP)).toEqual({
      tomServerUrl: 'https://tom.twake.app',
      tomServerName: 'twake.app',
      identityServerUrl: 'https://tom.twake.app',
      federatedIdentityServiceUrls: ['https://fed.twake.app'],
      liveKitUrl: 'https://meet.twake.app',
      meet: null,
      sideServiceUrl: null,
      sideServiceUserId: null,
      invitationsEnabled: true,
      profileUpdatesAllowed: false,
      bansEnabled: false,
      quietHoursEnabled: false,
      scribePlans: false,
      supportContact: '@support:twake.app',
      suggestionsUserId: null,
      commonSettings: { applicationUrl: null }
    })
  })

  it('offers bans only when the well-known switches them on (D252)', () => {
    const wellKnown = (bans: unknown): unknown => ({
      ...TWAKE_APP,
      'app.twake.chat': { enable_bans: bans }
    })
    expect(parseTwakeServices(TWAKE_APP).bansEnabled).toBe(false)
    expect(parseTwakeServices(wellKnown(true)).bansEnabled).toBe(true)
    expect(parseTwakeServices(wellKnown('yes')).bansEnabled).toBe(false)
  })

  // The module of Synapse that applies the schedule is there (D768)
  it('offers the notification schedule only when the well-known says quiet_hours: true', () => {
    const wellKnown = (quietHours: unknown): unknown => ({
      ...TWAKE_APP,
      'app.twake.chat': { quiet_hours: quietHours }
    })
    expect(parseTwakeServices(TWAKE_APP).quietHoursEnabled).toBe(false)
    expect(parseTwakeServices(wellKnown(true)).quietHoursEnabled).toBe(true)
    expect(parseTwakeServices(wellKnown('true')).quietHoursEnabled).toBe(false)
    expect(parseTwakeServices(wellKnown(1)).quietHoursEnabled).toBe(false)
  })

  it('asks the side service for the Scribe of the plan only when the well-known says scribe_plans: true', () => {
    const wellKnown = (scribePlans: unknown): unknown => ({
      ...TWAKE_APP,
      'app.twake.chat': { scribe_plans: scribePlans }
    })
    expect(parseTwakeServices(TWAKE_APP).scribePlans).toBe(false)
    expect(parseTwakeServices(wellKnown(true)).scribePlans).toBe(true)
    expect(parseTwakeServices(wellKnown('true')).scribePlans).toBe(false)
  })

  it('drops a service that is not https, keeps http on the loopback (D210)', () => {
    const services = parseTwakeServices({
      ...TWAKE_APP,
      't.server': { base_url: 'http://tom.evil.org', server_name: 'x' },
      'm.identity_server': { base_url: 'http://127.0.0.1:3001/' },
      'm.federated_identity_services': {
        base_urls: ['http://fed.evil.org', 'https://fed.twake.app', 'junk']
      },
      'org.matrix.msc4143.rtc_foci': [
        { livekit_base_url: 'http://meet.evil.org', type: 'livekit' }
      ],
      'app.twake.chat': {
        meet: { base_url: 'http://meet.evil.org' },
        side_service: { base_url: 'http://side.evil.org' }
      }
    })
    expect(services.tomServerUrl).toBe(null)
    expect(services.identityServerUrl).toBe('http://127.0.0.1:3001')
    expect(services.federatedIdentityServiceUrls).toEqual([
      'https://fed.twake.app'
    ])
    expect(services.liveKitUrl).toBe(null)
    expect(services.meet).toBe(null)
    expect(services.sideServiceUrl).toBe(null)
  })

  it('reads Meet and what it is switched on for (D30)', () => {
    expect(
      parseTwakeServices({
        'app.twake.chat': {
          meet: {
            base_url: 'https://meet.a.org/',
            features: { recording: true, subtitles: 'yes' }
          }
        }
      }).meet
    ).toEqual({
      baseUrl: 'https://meet.a.org',
      features: { recording: true, subtitles: false, transcription: false }
    })
    expect(
      parseTwakeServices({ 'app.twake.chat': { meet: { features: {} } } }).meet
    ).toBe(null)
  })

  describe('the base URL of the side service (D405)', () => {
    const read = (app: unknown): string | null =>
      parseTwakeServices({ 'app.twake.chat': app }).sideServiceUrl

    it('reads side_service, without trailing slash', () => {
      expect(read({ side_service: { base_url: 'https://side.a.org/' } })).toBe(
        'https://side.a.org'
      )
    })

    it('falls back on the former assistants key', () => {
      expect(read({ assistants: { base_url: 'https://old.a.org/' } })).toBe(
        'https://old.a.org'
      )
    })

    it('takes side_service over assistants when both are there', () => {
      expect(
        read({
          side_service: { base_url: 'https://side.a.org' },
          assistants: { base_url: 'https://old.a.org' }
        })
      ).toBe('https://side.a.org')
    })

    it('falls back on assistants when side_service has no usable URL', () => {
      expect(
        read({
          side_service: { base_url: 'http://side.evil.org' },
          assistants: { base_url: 'https://old.a.org' }
        })
      ).toBe('https://old.a.org')
    })

    it('has none without either key', () => {
      expect(read({})).toBe(null)
      expect(read({ side_service: {}, assistants: {} })).toBe(null)
    })
  })

  it('has no ToM, no calls and no federation for a plain homeserver', () => {
    expect(
      parseTwakeServices({ 'm.homeserver': { base_url: 'https://m.org' } })
    ).toEqual({
      tomServerUrl: null,
      tomServerName: null,
      identityServerUrl: null,
      federatedIdentityServiceUrls: [],
      liveKitUrl: null,
      meet: null,
      sideServiceUrl: null,
      sideServiceUserId: null,
      invitationsEnabled: false,
      profileUpdatesAllowed: true,
      bansEnabled: false,
      quietHoursEnabled: false,
      scribePlans: false,
      supportContact: null,
      suggestionsUserId: null,
      commonSettings: null
    })
  })

  it('reads the common settings only when they are switched on (D38)', () => {
    const read = (common_settings: unknown): CommonSettings | null =>
      parseTwakeServices({ 'app.twake.chat': { common_settings } })
        .commonSettings
    expect(
      read({ enabled: true, application_url: 'https://{username}.a.org/s' })
    ).toEqual({ applicationUrl: 'https://{username}.a.org/s' })
    expect(read({ enabled: false, application_url: 'https://a.org' })).toBe(
      null
    )
  })

  it('puts the username in the page of the common settings', () => {
    const settings = { applicationUrl: 'https://{username}-settings.a.org/' }
    expect(commonSettingsUrlFor(settings, '@alice:a.org')).toBe(
      'https://alice-settings.a.org/'
    )
    expect(
      commonSettingsUrlFor({ applicationUrl: 'https://a.org' }, '@alice:a.org')
    ).toBe(null)
    expect(commonSettingsUrlFor({ applicationUrl: null }, '@alice:a.org')).toBe(
      null
    )
    expect(
      commonSettingsUrlFor(
        { applicationUrl: 'javascript:alert("{username}")' },
        '@alice:a.org'
      )
    ).toBe(null)
  })

  it('knows the three shared themes only', () => {
    expect(parseSharedTheme('auto')).toBe('auto')
    expect(parseSharedTheme('system')).toBe(null)
  })

  it('ignores a service whose address is not a URL', () => {
    const services = parseTwakeServices({
      't.server': { base_url: 'not a url' },
      'org.matrix.msc4143.rtc_foci': [{ type: 'livekit', livekit_base_url: 3 }]
    })

    expect(services.tomServerUrl).toBe(null)
    expect(services.liveKitUrl).toBe(null)
  })

  it('takes the LiveKit focus among others', () => {
    expect(
      parseTwakeServices({
        'org.matrix.msc4143.rtc_foci': [
          { type: 'other', url: 'https://x.org' },
          { type: 'livekit', livekit_base_url: 'https://meet.a.org/' }
        ]
      }).liveKitUrl
    ).toBe('https://meet.a.org')
  })

  it('reads the token service under its name in the spec too', () => {
    expect(
      parseTwakeServices({
        'org.matrix.msc4143.rtc_foci': [
          { type: 'livekit', livekit_service_url: 'https://rtc.a.org/jwt' }
        ]
      }).liveKitUrl
    ).toBe('https://rtc.a.org/jwt')
  })

  it('reads the listener of the suggestions, a valid Matrix id only (D74)', () => {
    const read = (value: unknown): string | null =>
      parseTwakeServices({ 'app.twake.chat': { suggestions_user_id: value } })
        .suggestionsUserId
    expect(read(' @twake-assistant:example.com ')).toBe(
      '@twake-assistant:example.com'
    )
    expect(read('twake-assistant')).toBe(null)
    expect(read(42)).toBe(null)
    expect(parseTwakeServices({}).suggestionsUserId).toBe(null)
  })

  it('reads the account of the side service, a valid Matrix id only (calls, 2026-12-10)', () => {
    const read = (value: unknown): string | null =>
      parseTwakeServices({
        'app.twake.chat': {
          side_service: { base_url: 'https://side.a.org', user_id: value }
        }
      }).sideServiceUserId
    expect(read(' @twake-chat-side:example.com ')).toBe(
      '@twake-chat-side:example.com'
    )
    expect(read('twake-chat-side')).toBe(null)
    expect(read(42)).toBe(null)
    expect(read(undefined)).toBe(null)
    expect(parseTwakeServices({}).sideServiceUserId).toBe(null)
  })

  it('gives no service for something that is not a document', () => {
    expect(parseTwakeServices('nope').tomServerUrl).toBe(null)
    expect(parseTwakeServices(null).federatedIdentityServiceUrls).toEqual([])
  })

  it('reads the namespaced keys before the former ones', () => {
    const services = parseTwakeServices({
      'app.twake.tom': { base_url: 'https://new.tom.app', server_name: 'new' },
      't.server': { base_url: 'https://old.tom.app', server_name: 'old' },
      'app.twake.federated_identity_services': {
        base_urls: ['https://new.fed.app']
      },
      'm.federated_identity_services': { base_urls: ['https://old.fed.app'] }
    })

    expect(services.tomServerUrl).toBe('https://new.tom.app')
    expect(services.tomServerName).toBe('new')
    expect(services.federatedIdentityServiceUrls).toEqual([
      'https://new.fed.app'
    ])
  })
})
