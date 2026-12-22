import { randomId } from '@/domain/randomId'

const EMBED_PREFIX = '/embed/'
const EMBED_CALLBACK_PATH = '/embed/callback'
export const INTENTS_PATH = '/intents'
const CHANNEL = 'twake-chat:embed-sso'
const STATE_PREFIX = 'embed-'
const SILENT_TIMEOUT_MS = 10_000
export const PROMPT_NONE_TIMEOUT_MS = 3_000
export const POPUP_FEATURES = 'popup,width=520,height=680'

export function isSpaceEmbed(path: string = window.location.pathname): boolean {
  return path.startsWith(EMBED_PREFIX)
}

export function isEmbedded(path: string = window.location.pathname): boolean {
  return isSpaceEmbed(path) || path === INTENTS_PATH
}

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
      if (url.searchParams.get('state') !== state) return
      clearTimeout(timer)
      channel.close()
      resolve(url)
    }
  })
}

function redirectUrl(state: string): string {
  return `${window.location.origin}${EMBED_CALLBACK_PATH}?state=${state}`
}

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

export function signInSilently(
  ssoLoginUrl: (redirectUrl: string) => string
): Promise<URL> {
  return signInInFrame(state => ssoLoginUrl(redirectUrl(state)))
}

export async function signInInPopup(
  authorize: (state: string) => Promise<string> | string
): Promise<URL> {
  const popup = window.open('', 'twake-chat-sign-in', POPUP_FEATURES)
  if (!popup) throw new Error('popup_blocked')
  popup.opener = null
  const state = STATE_PREFIX + randomId()
  const answer = callbackFor(state)
  try {
    popup.location.href = await authorize(state)
  } catch (error) {
    popup.close()
    throw error
  }
  return answer
}

export function signInWithPopup(
  ssoLoginUrl: (redirectUrl: string) => string
): Promise<URL> {
  return signInInPopup(state => ssoLoginUrl(redirectUrl(state)))
}
