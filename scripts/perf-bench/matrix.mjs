export const HOMESERVER =
  process.env.BENCH_HOMESERVER ?? 'http://127.0.0.1:8008'
export const LOAD_USERS = Number(process.env.BENCH_LOAD_USERS ?? 100)
export const LOAD_ROOMS = 10
export const loadUser = i => `load${String(i).padStart(3, '0')}`
export const loadRoomName = i => `Load room ${i + 1}`
export const MEDIA_ROOM = 'Perf media'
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

export async function inBatches(count, make, parallel = 10) {
  let next = 0
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      while (next < count) await make(next++)
    })
  )
}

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
