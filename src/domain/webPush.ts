export interface WebPushConfig {
  vapidPublicKey: string
  gatewayUrl: string
  appId: string
}

export interface WebPushSubscription {
  endpoint: string
  p256dh: string
  auth: string
}

export interface WebPushContent {
  lang: string
  body: string
  inRoom: string
  encryptedBody: string
  callBody: string
  quietCallBody?: string
  callAnswer: string
  callDecline: string
  assistantBody: string
}

export interface WebPushPayload extends WebPushContent {
  showText: boolean
  ringsCalls: boolean
}
