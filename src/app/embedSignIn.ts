import { randomId } from '@/domain/randomId'

/**
 * Sign-in of Chat inside Twake Space (ADR 010, DECISION.md D39). The frame
 * never leaves its page: the identity provider refuses to show its portal
 * in a frame, and a frame that navigated there would stay blank. The SSO of
 * Synapse runs in a hidden frame, or in a popup when the identity provider
 * has to show its page; both come back on EMBED_CALLBACK_PATH, which hands
 * the URL to the page that asked over a BroadcastChannel (a popup may lose
 * its `opener` on the way, a channel does not). The sign-in of the Twake SSO
 * (Drive, D36) goes through a popup the same way, back on its own redirect
 * URI: a `state` starting with STATE_PREFIX marks a callback to hand over.
 * Standalone, the Twake SSO of the platform bar (D64) is tried in a hidden
 * frame first, the same way, so that the page is not loaded twice (D511).
 */
const EMBED_PREFIX = '/embed/'
const EMBED_CALLBACK_PATH = '/embed/callback'
/** The service page of the intents Twake Mail starts (cozy-interapp). */
export const INTENTS_PATH = '/intents'
// Also in public/embed/relay.js, which nginx serves on /oidc/callback (D511)
const CHANNEL = 'twake-chat:embed-sso'
const STATE_PREFIX = 'embed-'
// The SSO of Synapse cannot be asked for `prompt=none`: a portal that waits
// for the user, blocked in the hidden frame, is only told by its silence
const SILENT_TIMEOUT_MS = 10_000
// With `prompt=none` the identity provider answers at once, even « no »:
// only a frame that does not load (refused, offline) stays silent (D511)
export const PROMPT_NONE_TIMEOUT_MS = 3_000
/** The window of a sign-in, or of a re-authentication of the SSO. */
export const POPUP_FEATURES = 'popup,width=520,height=680'

/**
 * The pages a host frames: `/embed/` (Twake Space) and `/intents` (the intent
 * SHARE of Twake Mail). Both sign in in a hidden frame, then a popup.
 */
export function isEmbedded(path: string = window.location.pathname): boolean {
  return path.startsWith(EMBED_PREFIX) || path === INTENTS_PATH
}

/**
 * On the callback of a sign-in of the frame: hands the URL to the page that
 * asked, then a popup closes (a hidden frame is removed by its page). True
 * when it did, and the app must not start.
 */
export function relayEmbedCallback(
  location: { pathname: string; href: string } = window.location
): boolean {
  const state = new URL(location.href).searchParams.get('state') ?? ''
  if (
    location.pathname !== EMBED_CALLBACK_PATH &&
    !state.startsWith(STATE_PREFIX)
  ) {
    return false
  }
  const channel = new BroadcastChannel(CHANNEL)
  channel.postMessage(location.href)
  channel.close()
  window.close()
  return true
}

/** The callback URL that carries `state`, or a rejection after `timeoutMs`. */
function callbackFor(state: string, timeoutMs?: number): Promise<URL> {
  return new Promise((resolve, reject) => {
    const channel = new BroadcastChannel(CHANNEL)
    const timer =
      timeoutMs === undefined
        ? undefined
        : setTimeout(() => {
            channel.close()
            reject(new Error('no answer from the SSO'))
          }, timeoutMs)
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (typeof event.data !== 'string') return
      const url = new URL(event.data)
      // Another frame's sign-in, or an older one of this frame
      if (url.searchParams.get('state') !== state) return
      clearTimeout(timer)
      channel.close()
      resolve(url)
    }
  })
}

/** Synapse keeps the query of the redirect URL and adds `loginToken`. */
function redirectUrl(state: string): string {
  return `${window.location.origin}${EMBED_CALLBACK_PATH}?state=${state}`
}

/**
 * Signs in in a hidden frame: `authorize` gives the URL of the SSO for a
 * `state`, whose callback comes back here; a rejection when the SSO does
 * not answer within `timeoutMs` (it waits for the user, or the frame is
 * refused).
 */
export async function signInInFrame(
  authorize: (state: string) => Promise<string> | string,
  timeoutMs = SILENT_TIMEOUT_MS
): Promise<URL> {
  const state = STATE_PREFIX + randomId()
  const src = await authorize(state)
  const answer = callbackFor(state, timeoutMs)
  const frame = document.createElement('iframe')
  frame.hidden = true
  frame.src = src
  document.body.append(frame)
  try {
    return await answer
  } finally {
    frame.remove()
  }
}

/** Signs in through the SSO of Synapse in a hidden frame: the callback URL. */
export function signInSilently(
  ssoLoginUrl: (redirectUrl: string) => string
): Promise<URL> {
  return signInInFrame(state => ssoLoginUrl(redirectUrl(state)))
}

/**
 * Signs in in a popup: `authorize` gives the URL of the SSO for a `state`,
 * whose callback comes back here. The popup opens at once, before any wait:
 * this must run from a click, or the browser blocks it.
 */
export async function signInInPopup(
  authorize: (state: string) => Promise<string> | string
): Promise<URL> {
  const popup = window.open('', 'twake-chat-sign-in', POPUP_FEATURES)
  if (!popup) throw new Error('popup_blocked')
  // The pages of the SSO, maybe of a server the user just typed, never
  // reach this tab: the callback comes back over the channel
  popup.opener = null
  const state = STATE_PREFIX + randomId()
  // ponytail: a popup closed by the user leaves its channel open until the
  // page goes; `popup.closed` lies once the popup lost its opener
  const answer = callbackFor(state)
  try {
    popup.location.href = await authorize(state)
  } catch (error) {
    popup.close()
    throw error
  }
  return answer
}

/** Signs in through the SSO of Synapse in a popup: the callback URL. */
export function signInWithPopup(
  ssoLoginUrl: (redirectUrl: string) => string
): Promise<URL> {
  return signInInPopup(state => ssoLoginUrl(redirectUrl(state)))
}
