import { type MatrixClient } from 'matrix-js-sdk'

import { MatrixPushPusher } from './MatrixPushPusher'

describe('MatrixPushPusher', () => {
  it('sets a full-format pusher, so that the gateway gets the sender, the room, the choice of the device and the account', async () => {
    const setPusher = jest.fn().mockResolvedValue({})
    const client = {
      setPusher,
      getUserId: () => '@alice:example.org'
    } as Partial<MatrixClient> as MatrixClient

    await new MatrixPushPusher(client).save(
      { endpoint: 'https://push.test/e', p256dh: 'key', auth: 'secret' },
      { vapidPublicKey: 'v', gatewayUrl: 'https://push.test/n', appId: 'app' },
      {
        lang: 'fr',
        body: 'Nouveau message',
        inRoom: 'dans',
        encryptedBody: 'Vous avez un message chiffré',
        callAnswer: 'Join the call',
        callDecline: 'Decline',
        callBody: 'vous appelle',
        assistantBody: 'demande son assistant',
        showText: false,
        ringsCalls: false
      }
    )

    const [pusher] = setPusher.mock.calls[0] as [
      {
        app_id: string
        pushkey: string
        append: boolean
        data: { format: string; default_payload: unknown }
      }
    ]
    expect(pusher.append).toBe(true)
    expect(pusher.app_id).toBe('app')
    expect(pusher.pushkey).toBe('key')
    expect(pusher.data.format).toBe('full')
    expect(pusher.data.default_payload).toEqual({
      title: 'Twake Chat',
      body: 'Nouveau message',
      in_room: 'dans',
      encrypted_body: 'Vous avez un message chiffré',
      call_body: 'vous appelle',
      call_answer: 'Join the call',
      call_decline: 'Decline',
      rings_calls: false,
      assistant_body: 'demande son assistant',
      show_text: false,
      user_id: '@alice:example.org'
    })
  })

  it('sets the pusher of the Teams tab with the data as it came: the service needs the type and the sender, that `event_id_only` leaves out', async () => {
    const setPusher = jest.fn().mockResolvedValue({})
    const client = { setPusher } as Partial<MatrixClient> as MatrixClient

    await new MatrixPushPusher(client).saveTeamsPusher(
      {
        appId: 'teams.activity',
        pushkey: 'random',
        data: { url: 'https://teams.test/push' }
      },
      'fr'
    )

    expect(setPusher).toHaveBeenCalledWith({
      kind: 'http',
      app_id: 'teams.activity',
      pushkey: 'random',
      app_display_name: 'Twake Chat',
      device_display_name: 'Twake Chat (Teams)',
      lang: 'fr',
      data: { url: 'https://teams.test/push' }
    })
  })

  it('finds the pusher of the Teams tab by its app and its key', async () => {
    const client = {
      getPushers: () =>
        Promise.resolve({
          pushers: [
            { app_id: 'web', pushkey: 'random' },
            { app_id: 'teams.activity', pushkey: 'other' }
          ]
        })
    } as Partial<MatrixClient> as MatrixClient
    const pusher = new MatrixPushPusher(client)

    expect(
      await pusher.hasTeamsPusher({ appId: 'teams.activity', pushkey: 'other' })
    ).toBe(true)
    expect(
      await pusher.hasTeamsPusher({
        appId: 'teams.activity',
        pushkey: 'random'
      })
    ).toBe(false)
  })
})
