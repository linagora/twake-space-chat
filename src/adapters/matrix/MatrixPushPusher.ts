import { type MatrixClient } from 'matrix-js-sdk'

import { type PushPusher } from '@/application/ports/PushPusher'
import {
  type WebPushConfig,
  type WebPushPayload,
  type WebPushSubscription
} from '@/domain/webPush'

/**
 * The pusher of a browser, as the Flutter web client sets it: the push key is
 * the p256dh key, and the gateway (Sygnal) gets the endpoint and the auth
 * secret in `data`. Format `full`, so that Sygnal passes the sender, the
 * room name and the content (an encrypted room carries ciphertext only).
 * Pushers of other browsers stay: each one has its own push key. The
 * accounts of one browser share its push key (D373): `append` keeps the
 * pusher of each, and the push names its account for the click.
 */
export class MatrixPushPusher implements PushPusher {
  readonly #client: MatrixClient

  constructor(client: MatrixClient) {
    this.#client = client
  }

  async save(
    subscription: WebPushSubscription,
    config: WebPushConfig,
    content: WebPushPayload
  ): Promise<void> {
    // The SDK types `data` with the fields it knows only
    const data = {
      url: config.gatewayUrl,
      format: 'full',
      endpoint: subscription.endpoint,
      auth: subscription.auth,
      events_only: true,
      default_payload: {
        title: 'Twake Chat',
        body: content.body,
        in_room: content.inRoom,
        encrypted_body: content.encryptedBody,
        call_body: content.callBody,
        quiet_call_body: content.quietCallBody,
        call_answer: content.callAnswer,
        call_decline: content.callDecline,
        // Off without calls (D855): the worker shows no ring
        rings_calls: content.ringsCalls,
        assistant_body: content.assistantBody,
        // The worker shows the text of a message in the clear, or not (D70)
        show_text: content.showText,
        // The account the push is for: its click opens that account (D373)
        user_id: this.#client.getUserId()
      }
    }
    await this.#client.setPusher({
      kind: 'http',
      app_id: config.appId,
      pushkey: subscription.p256dh,
      app_display_name: 'Twake Chat',
      device_display_name: 'Twake Chat (web)',
      lang: content.lang,
      data,
      // Without it, the server deletes the pushers of the other accounts
      // with this push key (spec: POST /pushers/set)
      append: true
    })
  }

  async remove(
    subscription: WebPushSubscription,
    config: WebPushConfig
  ): Promise<void> {
    // The API removes a pusher with a null kind; the SDK types it as a string
    const kind = null as never
    await this.#client.setPusher({
      kind,
      app_id: config.appId,
      pushkey: subscription.p256dh,
      app_display_name: 'Twake Chat',
      device_display_name: 'Twake Chat (web)',
      lang: 'en',
      data: {}
    })
  }
}
