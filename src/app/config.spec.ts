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

  it('keeps an http(s) link to Twake Space, and drops anything else', () => {
    const read = (url?: string): string | null =>
      readConfig({ TWAKE_SPACE_URL: url } as Window).twakeSpaceUrl

    expect(read('https://space.twake.app/chat')).toBe(
      'https://space.twake.app/chat'
    )
    expect(read('javascript:alert(1)')).toBe(null)
    expect(read(undefined)).toBe(null)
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
})
