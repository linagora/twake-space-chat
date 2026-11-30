import { type MatrixClient } from 'matrix-js-sdk'

import { MatrixPushPusher } from './MatrixPushPusher'

describe('MatrixPushPusher', () => {
  it('sets a full-format pusher, so that the gateway gets the sender, the room, the choice of the device and the account', async () => {
    const setPusher = jest.fn().mockResolvedValue({})
    // Only setPusher and getUserId are used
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
    // The other accounts of the browser share the push key: theirs stay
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
})
