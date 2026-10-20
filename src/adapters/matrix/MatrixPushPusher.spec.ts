import { type MatrixClient } from 'matrix-js-sdk'

import { MatrixPushPusher } from './MatrixPushPusher'

describe('MatrixPushPusher', () => {
  it('sets a full-format pusher, so that the gateway gets the sender, the room and the choice of the device', async () => {
    const setPusher = jest.fn().mockResolvedValue({})
    // Only setPusher is used
    const client = { setPusher } as Partial<MatrixClient> as MatrixClient

    await new MatrixPushPusher(client).save(
      { endpoint: 'https://push.test/e', p256dh: 'key', auth: 'secret' },
      { vapidPublicKey: 'v', gatewayUrl: 'https://push.test/n', appId: 'app' },
      {
        lang: 'fr',
        body: 'Nouveau message',
        inRoom: 'dans',
        encryptedBody: 'Vous avez un message chiffré',
        callBody: 'vous appelle',
        assistantBody: 'demande son assistant',
        showText: false
      }
    )

    const [pusher] = setPusher.mock.calls[0] as [
      {
        app_id: string
        pushkey: string
        data: { format: string; default_payload: unknown }
      }
    ]
    expect(pusher.app_id).toBe('app')
    expect(pusher.pushkey).toBe('key')
    expect(pusher.data.format).toBe('full')
    expect(pusher.data.default_payload).toEqual({
      title: 'Twake Chat',
      body: 'Nouveau message',
      in_room: 'dans',
      encrypted_body: 'Vous avez un message chiffré',
      call_body: 'vous appelle',
      assistant_body: 'demande son assistant',
      show_text: false
    })
  })
})
