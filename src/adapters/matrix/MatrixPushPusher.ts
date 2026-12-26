import { type MatrixClient } from 'matrix-js-sdk'

import { type PushPusher } from '@/application/ports/PushPusher'
import { type TeamsPusher, type TeamsPusherKey } from '@/domain/teamsPusher'
import {
  type WebPushConfig,
  type WebPushPayload,
  type WebPushSubscription
} from '@/domain/webPush'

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
        rings_calls: content.ringsCalls,
        assistant_body: content.assistantBody,
        show_text: content.showText,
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
      append: true
    })
  }

  async remove(
    subscription: WebPushSubscription,
    config: WebPushConfig
  ): Promise<void> {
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

  async hasTeamsPusher({ appId, pushkey }: TeamsPusherKey): Promise<boolean> {
    const { pushers } = await this.#client.getPushers()
    return pushers.some(
      pusher => pusher.app_id === appId && pusher.pushkey === pushkey
    )
  }

  async saveTeamsPusher(
    { appId, pushkey, data }: TeamsPusher,
    lang: string
  ): Promise<void> {
    await this.#client.setPusher({
      kind: 'http',
      app_id: appId,
      pushkey,
      app_display_name: 'Twake Chat',
      device_display_name: 'Twake Chat (Teams)',
      lang,
      data
    })
  }
}
