// Shared by the seed and the load generator of the perf bench: plain calls to
// the Synapse of the e2e stack (e2e/scripts/start.sh), no SDK.
export const HOMESERVER =
  process.env.BENCH_HOMESERVER ?? 'http://127.0.0.1:8008'
export const LOAD_USERS = Number(process.env.BENCH_LOAD_USERS ?? 100)
export const LOAD_ROOMS = 10
export const loadUser = i => `load${String(i).padStart(3, '0')}`
export const loadRoomName = i => `Load room ${i + 1}`
export const MEDIA_ROOM = 'Perf media'
// One per scenario file that writes, so that they can be developed side by side
export const WRITE_ROOMS = [
  'Perf write A',
  'Perf write B',
  'Perf write C',
  'Perf write D'
]

export async function call(method, path, token, body, raw = false) {
  const response = await fetch(HOMESERVER + path, {
    method,
    headers: {
      ...(!raw && { 'content-type': 'application/json' }),
      ...(raw && { 'content-type': raw }),
      ...(token && { authorization: `Bearer ${token}` })
    },
    body: raw ? body : body && JSON.stringify(body)
  })
  const json = await response.json().catch(() => ({}))
  // The joins of one room are limited by Synapse (rc_joins_per_room): the
  // seed waits; load.mjs passes no `retry`, a 429 is a failure there
  if (response.status === 429 && call.retry) {
    await new Promise(resolve =>
      setTimeout(resolve, (json.retry_after_ms ?? 1000) + 50)
    )
    return call(method, path, token, body, raw)
  }
  if (!response.ok)
    throw new Error(
      `${method} ${path} ${response.status} ${JSON.stringify(json)}`
    )
  return json
}

export const login = async (user, password = 'password') =>
  (
    await call('POST', '/_matrix/client/v3/login', null, {
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user },
      password
    })
  ).access_token

export const room = id => encodeURIComponent(id)

/** Runs `make(i)` for i in [0, count) with at most `parallel` in flight. */
export async function inBatches(count, make, parallel = 10) {
  let next = 0
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      while (next < count) await make(next++)
    })
  )
}

/** The joined rooms of `token` by name. */
export async function roomsByName(token) {
  const { joined_rooms: joined } = await call(
    'GET',
    '/_matrix/client/v3/joined_rooms',
    token
  )
  const names = new Map()
  await inBatches(joined.length, async i => {
    const state = await fetch(
      `${HOMESERVER}/_matrix/client/v3/rooms/${room(joined[i])}/state/m.room.name`,
      { headers: { authorization: `Bearer ${token}` } }
    )
    if (state.ok) names.set((await state.json()).name, joined[i])
  })
  return names
}
