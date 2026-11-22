/* eslint-disable no-console -- a script run by hand reports on the console */
// The load of the perf bench: LOAD_USERS accounts of the e2e stack, each in a
// sliding sync long poll, and user actions fired at a fixed rate (open loop:
// an action never waits for the one before, so a slow server shows as a rate
// not delivered, as in a twake-hotspot run).
//
//   node scripts/perf-bench/load.mjs --rate 20 --duration 300 [--users 100]
//
// Prints one JSON line a second on stderr (rate delivered so far) and, at the
// end or on SIGTERM, one JSON summary on stdout: per action the calls, mean,
// p99 and failures, the rate delivered and `valid` (at least 95 % of the
// actions fired answered within 10 s of the end, no more than 1 % of failures). Seed first: seed.mjs.
import { writeSync } from 'node:fs'

import {
  HOMESERVER,
  LOAD_ROOMS,
  LOAD_USERS,
  call,
  inBatches,
  loadRoomName,
  loadUser,
  login,
  room,
  roomsByName
} from './matrix.mjs'

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`)
  return at < 0 ? fallback : Number(process.argv[at + 1])
}
const RATE = arg('rate', 20)
const DURATION = arg('duration', 300)
const USERS = arg('users', LOAD_USERS)

const stats = new Map()
const record = (action, ms, failed) => {
  const entry = stats.get(action) ?? { times: [], failures: 0 }
  entry.times.push(ms)
  if (failed) entry.failures += 1
  stats.set(action, entry)
}
async function timed(action, run) {
  const startedAt = performance.now()
  try {
    await run()
    record(action, performance.now() - startedAt, false)
  } catch {
    record(action, performance.now() - startedAt, true)
  }
}

const users = []
await inBatches(USERS, async i => {
  const token = await login(loadUser(i))
  users.push({ id: `@${loadUser(i)}:localhost`, token, lastEvent: new Map() })
})
const rooms = await roomsByName(users[0].token)
const roomIds = Array.from({ length: LOAD_ROOMS }, (_, i) =>
  rooms.get(loadRoomName(i))
).filter(Boolean)
if (roomIds.length === 0) throw new Error('No load room: run seed.mjs first')

// Each account keeps a sliding sync connection open, as a signed-in tab does
let isStopped = false
const SYNC = '/_matrix/client/unstable/org.matrix.simplified_msc3575/sync'
async function syncLoop(user) {
  let pos
  while (!isStopped) {
    const startedAt = performance.now()
    try {
      const answer = await call(
        'POST',
        `${SYNC}?timeout=20000${pos ? `&pos=${pos}` : ''}`,
        user.token,
        {
          conn_id: 'load',
          lists: {
            all: { ranges: [[0, 19]], timeline_limit: 1, required_state: [] }
          },
          extensions: { receipts: { enabled: true }, typing: { enabled: true } }
        }
      )
      // The first response is the one an « Open the app » waits for
      record(
        pos ? 'Receive new events (sync)' : 'Open the app (first sync)',
        performance.now() - startedAt,
        false
      )
      pos = answer.pos
    } catch {
      record('Receive new events (sync)', performance.now() - startedAt, true)
      pos = undefined
      await new Promise(resolve => setTimeout(resolve, 1000))
    }
  }
}

let sequence = 0
const pick = list => list[Math.floor(Math.random() * list.length)]
const sendPath = (roomId, type) =>
  `/_matrix/client/v3/rooms/${room(roomId)}/send/${type}/load${process.pid}x${sequence++}`

// The mix of a twake-hotspot run, by weight
const ACTIONS = [
  [
    30,
    'Send a message',
    async (user, roomId) => {
      const { event_id: eventId } = await call(
        'PUT',
        sendPath(roomId, 'm.room.message'),
        user.token,
        {
          msgtype: 'm.text',
          body: `load ${sequence} lorem ipsum dolor sit amet`
        }
      )
      user.lastEvent.set(roomId, eventId)
    }
  ],
  [
    20,
    'Start typing a message',
    (user, roomId) =>
      call(
        'PUT',
        `/_matrix/client/v3/rooms/${room(roomId)}/typing/${encodeURIComponent(user.id)}`,
        user.token,
        {
          typing: true,
          timeout: 4000
        }
      )
  ],
  [
    15,
    'Refresh the presence of the people shown',
    user =>
      call(
        'GET',
        `/_matrix/client/v3/presence/${encodeURIComponent(pick(users).id)}/status`,
        user.token
      )
  ],
  [
    15,
    'Open a conversation',
    (user, roomId) =>
      call(
        'GET',
        `/_matrix/client/v3/rooms/${room(roomId)}/messages?dir=b&limit=30`,
        user.token
      )
  ],
  [
    8,
    'Mark as read',
    async (user, roomId) => {
      const eventId = user.lastEvent.get(roomId)
      if (!eventId) return ACTIONS[0][2](user, roomId)
      await call(
        'POST',
        `/_matrix/client/v3/rooms/${room(roomId)}/receipt/m.read/${encodeURIComponent(eventId)}`,
        user.token,
        {}
      )
    }
  ],
  [
    7,
    'React to a message',
    async (user, roomId) => {
      const eventId = user.lastEvent.get(roomId)
      if (!eventId) return ACTIONS[0][2](user, roomId)
      await call('PUT', sendPath(roomId, 'm.reaction'), user.token, {
        'm.relates_to': {
          rel_type: 'm.annotation',
          event_id: eventId,
          key: pick(['👍', '🎉', '❤️', '😄'])
        }
      })
    }
  ],
  [
    5,
    'Reply to a message',
    async (user, roomId) => {
      const eventId = user.lastEvent.get(roomId)
      if (!eventId) return ACTIONS[0][2](user, roomId)
      await call('PUT', sendPath(roomId, 'm.room.message'), user.token, {
        msgtype: 'm.text',
        body: `load reply ${sequence}`,
        'm.relates_to': { 'm.in_reply_to': { event_id: eventId } }
      })
    }
  ]
]
const TOTAL_WEIGHT = ACTIONS.reduce((sum, [weight]) => sum + weight, 0)
function pickAction() {
  let at = Math.random() * TOTAL_WEIGHT
  for (const action of ACTIONS) {
    at -= action[0]
    if (at < 0) return action
  }
  return ACTIONS[0]
}

const quantile = (sorted, q) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0
function summary(elapsedS) {
  const actions = {}
  let done = 0
  let failures = 0
  for (const [name, { times, failures: failed }] of stats) {
    const sorted = [...times].sort((a, b) => a - b)
    actions[name] = {
      calls: times.length,
      meanMs: Math.round(times.reduce((a, b) => a + b, 0) / times.length),
      p99Ms: Math.round(quantile(sorted, 0.99)),
      failures: failed
    }
    if (!name.includes('sync')) {
      done += times.length
      failures += failed
    }
  }
  // Against what was fired: the first second of an open loop owes nothing
  const delivered = (done - failures) / Math.min(elapsedS, DURATION)
  return {
    users: users.length,
    rooms: roomIds.length,
    wantedRate: RATE,
    deliveredRate: Math.round(delivered * 10) / 10,
    fired,
    durationS: Math.round(elapsedS),
    valid: done - failures >= fired * 0.95 && failures <= done * 0.01,
    actions
  }
}

for (const user of users) void syncLoop(user)

let fired = 0
const startedAt = performance.now()
const elapsed = () => (performance.now() - startedAt) / 1000
const finish = () => {
  if (isStopped) return
  isStopped = true
  writeSync(1, `${JSON.stringify(summary(elapsed()))}\n`)
  process.exit(0)
}
process.on('SIGTERM', finish)
process.on('SIGINT', finish)

// Open loop: what the clock owes is fired, whatever is still in flight
const tick = setInterval(() => {
  if (elapsed() >= DURATION) {
    clearInterval(tick)
    // What is in flight gets 10 s to land, then counts as not delivered
    setTimeout(finish, 10_000)
    return
  }
  while (fired < elapsed() * RATE) {
    fired += 1
    const [, name, run] = pickAction()
    const user = pick(users)
    void timed(name, () => run(user, pick(roomIds)))
  }
}, 20)
const progress = setInterval(() => {
  if (isStopped) return clearInterval(progress)
  const now = summary(elapsed())
  console.error(
    JSON.stringify({
      t: now.durationS,
      delivered: now.deliveredRate,
      wanted: RATE
    })
  )
}, 5000)
console.error(
  `load: ${users.length} users, ${roomIds.length} rooms at ${HOMESERVER}, ${RATE} actions/s for ${DURATION} s`
)
