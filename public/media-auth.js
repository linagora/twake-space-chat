/* Twake Chat: the rules of the authenticated media of the homeserver that
 * push-sw.js applies, apart from it so that a spec can load it (D525+). The
 * worker adds `Authorization: Bearer` to the media GETs the browser makes by
 * itself (a <video src>), so that the browser streams the file. The tokens
 * live in memory only, by homeserver origin.
 */
/** Sent by a tab: this origin has this token (null: forget it). */
const MEDIA_TOKEN = 'twake-chat.media-token'
/** Sent by the worker to a tab, with a port: answer `{ token }` for the origin. */
const MEDIA_TOKEN_REQUEST = 'twake-chat.media-token-request'
/** Sent by a tab on sign-out: forget every token. */
const MEDIA_TOKEN_CLEAR = 'twake-chat.media-token-clear'

const MEDIA_PATH = /^\/_matrix\/client\/v1\/media\/(download|thumbnail)\//

/**
 * What to do with a request: null lets it through untouched (not a GET, not
 * a media path); else the origin whose token goes with it. An origin without
 * a token (the worker restarted) is asked of the tabs, which answer only for
 * their own homeserver: the token never goes to another origin.
 */
function planMediaRequest(url, method) {
  if (method !== 'GET') return null
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  return MEDIA_PATH.test(parsed.pathname) ? parsed.origin : null
}

/** Applies a message of a tab to the map of tokens. */
function applyMediaTokenMessage(tokens, data) {
  if (!data || typeof data !== 'object') return
  if (data.type === MEDIA_TOKEN_CLEAR) {
    tokens.clear()
    return
  }
  if (data.type !== MEDIA_TOKEN || typeof data.origin !== 'string') return
  let origin
  try {
    origin = new URL(data.origin).origin
  } catch {
    return
  }
  if (origin !== data.origin || !/^https?:/.test(origin)) return
  if (typeof data.token === 'string' && data.token !== '') {
    tokens.set(origin, data.token)
  } else {
    tokens.delete(origin)
  }
}

globalThis.MEDIA_TOKEN = MEDIA_TOKEN
globalThis.MEDIA_TOKEN_REQUEST = MEDIA_TOKEN_REQUEST
globalThis.MEDIA_TOKEN_CLEAR = MEDIA_TOKEN_CLEAR
globalThis.planMediaRequest = planMediaRequest
globalThis.applyMediaTokenMessage = applyMediaTokenMessage
