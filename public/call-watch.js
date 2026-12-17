const SESSION_DB = 'twake-chat-session'
const SESSION_STORE = 'session'
const DECLINE_TYPE = 'org.matrix.msc4310.rtc.decline'
const DECLINE_TYPES = [DECLINE_TYPE, 'm.rtc.decline']
const CALL_MEMBER_TYPE = 'org.matrix.msc3401.call.member'
const DEFAULT_EXPIRE_MS = 4 * 60 * 60 * 1000
const CALL_EVENTS_LIMIT = 50

function readVault(key) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(SESSION_DB, 1)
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

async function sendDecline(session, roomId, ringEventId, send = fetch) {
  const txn = `decline-${crypto.getRandomValues(new Uint32Array(2)).join('-')}`
  try {
    const response = await send(
      `${session.homeserverUrl}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/${DECLINE_TYPE}/${txn}`,
      {
        method: 'PUT',
        credentials: 'omit',
        headers: { ...authorized(session), 'Content-Type': 'application/json' },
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

const isRoomCall = content =>
  typeof content.device_id === 'string' &&
  (content.application ?? 'm.call') === 'm.call' &&
  (content.call_id ?? '') === ''

const hasExpired = (event, now) => {
  const { expires, created_ts: createdAt } = event.content
  const start =
    typeof createdAt === 'number' ? createdAt : event.origin_server_ts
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

function latestMembers(events) {
  const latest = new Map()
  for (const event of events) {
    if (event.type === CALL_MEMBER_TYPE && !latest.has(event.state_key)) {
      latest.set(event.state_key, event)
    }
  }
  return [...latest.values()]
}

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
