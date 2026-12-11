/** What the deployment gives for notifications with the tab closed (D22). */
export interface WebPushConfig {
  /** The public VAPID key of the push gateway, base64url. */
  vapidPublicKey: string
  /** Where the homeserver sends the pushes (a Sygnal `notify` URL). */
  gatewayUrl: string
  appId: string
}

/** A subscription of this browser to its push service; keys in base64url. */
export interface WebPushSubscription {
  endpoint: string
  p256dh: string
  auth: string
}

/** What the pusher tells the gateway, in the language of the account. */
export interface WebPushContent {
  lang: string
  /** The generic body of a notification, when there is no text to show. */
  body: string
  /** « in », as in « Alice in Project X »: the worker has no i18n. */
  inRoom: string
  /** The body of an encrypted message: the worker has no keys to read it. */
  encryptedBody: string
  /** « is calling you », after the name of whoever calls (D106). */
  callBody: string
  /** « started a call », after the name of whoever starts one without ringing. */
  quietCallBody?: string
  /** The button of the notification of a call. */
  callAnswer: string
  /** The button that declines a call, in the language of the account. */
  callDecline: string
  /** « wants to bring their assistant in », after the name of whoever asks (D132). */
  assistantBody: string
}

/** What the pusher carries: the content, and the choice of this device. */
export interface WebPushPayload extends WebPushContent {
  /** The text of a message in the clear shows; off: only who wrote. */
  showText: boolean
  /** Off without calls (CALLS_ENABLED, D855): the ring of a call shows nothing. */
  ringsCalls: boolean
}
