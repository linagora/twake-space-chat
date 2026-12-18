const MEDIA_TOKEN = 'twake-chat.media-token'
const MEDIA_TOKEN_REQUEST = 'twake-chat.media-token-request'
const MEDIA_TOKEN_CLEAR = 'twake-chat.media-token-clear'

const MEDIA_PATH = /^\/_matrix\/client\/v1\/media\/(download|thumbnail)\//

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

const THUMBNAIL_CACHE = 'twake-chat.thumbnails:'
const THUMBNAIL_MAX_ENTRIES = 300
const THUMBNAIL_MAX_BYTES = 160 * 1024
const THUMBNAIL_PATH = /^\/_matrix\/client\/v1\/media\/thumbnail\//

function thumbnailStoreName(userId) {
  return typeof userId === 'string' && userId !== ''
    ? THUMBNAIL_CACHE + userId
    : null
}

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
