/* Twake Chat: what push-sw.js does with the session of the page while a call
 * rings, apart from it so that a spec can load it (D579, reverses the « no
 * token » of D22). Two uses only: tell the caller the ring is declined, and
 * read whether the ring is over. The session is sealed as persistentSession.ts
 * seals it; the token is never logged nor kept after the ring.
 */
const SESSION_DB = 'twake-chat-session'
const SESSION_STORE = 'session'
/** The decline of MSC4075: sent as the SDK names it, read under both names. */
const DECLINE_TYPE = 'org.matrix.msc4310.rtc.decline'
const DECLINE_TYPES = [DECLINE_TYPE, 'm.rtc.decline']
const CALL_MEMBER_TYPE = 'org.matrix.msc3401.call.member'
/** A membership without `expires`: DEFAULT_EXPIRE_DURATION of matrix-js-sdk. */
const DEFAULT_EXPIRE_MS = 4 * 60 * 60 * 1000
/**
 * The newest events of the call: a whole room state may weigh megabytes, for
 * every member of a channel that rings. ponytail: a call of more than 50
 * devices may read as over; a filter on the state key if one ever does.
 */
const CALL_EVENTS_LIMIT = 50

/** The vault of the page (`indexedDbSessionVault`), read only. */
function readVault(key) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(SESSION_DB, 1)
    // Same shape as the page, which would never add its store to a database
    // this worker opened first at the same version
    request.onupgradeneeded = () => {
      request.result.createObjectStore(SESSION_STORE)
    }
    request.onerror = () => {
      reject(request.error)
    }
    request.onsuccess = () => {
      const db = request.result
      const read = db
        .transaction(SESSION_STORE)
        .objectStore(SESSION_STORE)
        .get(key)
      read.onerror = () => {
        db.close()
        reject(read.error)
      }
      read.onsuccess = () => {
        db.close()
        resolve(read.result)
      }
    }
  })
}

/** Null when it cannot be read: signed out, or another key sealed it. */
async function readSealedSession(get, userId) {
  try {
    const key = await get('key')
    const sealed = await get(`session:${userId}`)
    if (!key || !sealed) return null
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: sealed.iv },
      key,
      sealed.data
    )
    const session = JSON.parse(new TextDecoder().decode(plain))
    return session.userId === userId &&
      typeof session.homeserverUrl === 'string' &&
      typeof session.accessToken === 'string'
      ? session
      : null
  } catch {
    return null
  }
}

const authorized = session => ({
  Authorization: `Bearer ${session.accessToken}`
})

/** False when it did not reach the room: the user is then shown the room. */
async function sendDecline(session, roomId, ringEventId, send = fetch) {
  // getRandomValues: Safari < 15.4 has no crypto.randomUUID
  const txn = `decline-${crypto.getRandomValues(new Uint32Array(2)).join('-')}`
  try {
    const response = await send(
      `${session.homeserverUrl}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/${DECLINE_TYPE}/${txn}`,
      {
        method: 'PUT',
        credentials: 'omit',
        headers: { ...authorized(session), 'Content-Type': 'application/json' },
        // In the clear, as the ring it answers (D108): this worker has no keys
        body: JSON.stringify({
          'm.relates_to': { rel_type: 'm.reference', event_id: ringEventId }
        })
      }
    )
    return response.ok
  } catch {
    return false
  }
}

// The call of the room only, as `isRoomCallMembership`
const isRoomCall = content =>
  typeof content.device_id === 'string' &&
  (content.application ?? 'm.call') === 'm.call' &&
  (content.call_id ?? '') === ''

const hasExpired = (event, now) => {
  const { expires, created_ts: createdAt } = event.content
  const start =
    typeof createdAt === 'number' ? createdAt : event.origin_server_ts
  // As callRing.ts and matrix-js-sdk: 4 h without `expires` (D765)
  return (
    start + (typeof expires === 'number' ? expires : DEFAULT_EXPIRE_MS) <= now
  )
}

const isLive = (event, now) =>
  isRoomCall(event.content ?? {}) && !hasExpired(event, now)

const isDeclineOf = (event, userId, ringEventId) =>
  DECLINE_TYPES.includes(event.type) &&
  event.sender === userId &&
  event.content?.['m.relates_to']?.event_id === ringEventId

/** The newest event of each device in the call; `events` come newest first. */
function latestMembers(events) {
  const latest = new Map()
  for (const event of events) {
    if (event.type === CALL_MEMBER_TYPE && !latest.has(event.state_key)) {
      latest.set(event.state_key, event)
    }
  }
  return [...latest.values()]
}

/**
 * The ring is over: nobody is left in the call, the user is in it from another
 * device, or declined it there. Without any member read, nothing can be said.
 */
function ringIsOver(events, userId, ringEventId, now = Date.now()) {
  if (events.some(event => isDeclineOf(event, userId, ringEventId))) return true
  const members = latestMembers(events)
  if (members.length === 0) return false
  const live = members.filter(event => isLive(event, now))
  return live.length === 0 || live.some(event => event.sender === userId)
}

async function fetchRingIsOver(
  session,
  roomId,
  userId,
  ringEventId,
  send = fetch
) {
  const filter = JSON.stringify({ types: [CALL_MEMBER_TYPE, ...DECLINE_TYPES] })
  try {
    const response = await send(
      `${session.homeserverUrl}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=${CALL_EVENTS_LIMIT}&filter=${encodeURIComponent(filter)}`,
      { credentials: 'omit', headers: authorized(session) }
    )
    if (!response.ok) return false
    const { chunk } = await response.json()
    return ringIsOver(Array.isArray(chunk) ? chunk : [], userId, ringEventId)
  } catch {
    return false
  }
}

globalThis.readVault = readVault
globalThis.readSealedSession = readSealedSession
globalThis.sendDecline = sendDecline
globalThis.ringIsOver = ringIsOver
globalThis.fetchRingIsOver = fetchRingIsOver
