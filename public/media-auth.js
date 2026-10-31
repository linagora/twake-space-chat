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
function applyMediaTokenMessage(tokens, data, accounts) {
  if (!data || typeof data !== 'object') return
  if (data.type === MEDIA_TOKEN_CLEAR) {
    tokens.clear()
    if (accounts) accounts.clear()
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
    // Whose token it is: the account whose thumbnails are cached apart
    if (accounts) {
      if (typeof data.userId === 'string' && data.userId !== '') {
        accounts.set(origin, data.userId)
      } else {
        accounts.delete(origin)
      }
    }
  } else {
    tokens.delete(origin)
    if (accounts) accounts.delete(origin)
  }
}

/** Prefix of the cache of an account's thumbnails, deleted at its sign-out. */
const THUMBNAIL_CACHE = 'twake-chat.thumbnails:'
/** Bound: 300 entries of at most 160 kB, so 48 MB at worst. */
const THUMBNAIL_MAX_ENTRIES = 300
const THUMBNAIL_MAX_BYTES = 160 * 1024
const THUMBNAIL_PATH = /^\/_matrix\/client\/v1\/media\/thumbnail\//

/**
 * The store of an account, never shared with another. Null without a known
 * account: nothing is read from or kept in a store.
 */
function thumbnailStoreName(userId) {
  return typeof userId === 'string' && userId !== ''
    ? THUMBNAIL_CACHE + userId
    : null
}

/**
 * The key a thumbnail is cached under: its URL, which never holds the token
 * (it travels in a header). Null for anything else, a full download too. A
 * media is immutable by its MXC id, so the entry never goes stale.
 */
function thumbnailCacheKey(url, method) {
  if (method !== 'GET') return null
  try {
    const parsed = new URL(url)
    return THUMBNAIL_PATH.test(parsed.pathname)
      ? parsed.origin + parsed.pathname + parsed.search
      : null
  } catch {
    return null
  }
}

/** Whether an answer is kept: a full 200 that is small (the bound above). */
function isCacheableThumbnail(status, contentLength) {
  return (
    status === 200 && contentLength > 0 && contentLength <= THUMBNAIL_MAX_BYTES
  )
}

globalThis.thumbnailStoreName = thumbnailStoreName
globalThis.THUMBNAIL_MAX_ENTRIES = THUMBNAIL_MAX_ENTRIES
globalThis.thumbnailCacheKey = thumbnailCacheKey
globalThis.isCacheableThumbnail = isCacheableThumbnail
globalThis.MEDIA_TOKEN = MEDIA_TOKEN
globalThis.MEDIA_TOKEN_REQUEST = MEDIA_TOKEN_REQUEST
globalThis.MEDIA_TOKEN_CLEAR = MEDIA_TOKEN_CLEAR
globalThis.planMediaRequest = planMediaRequest
globalThis.applyMediaTokenMessage = applyMediaTokenMessage
