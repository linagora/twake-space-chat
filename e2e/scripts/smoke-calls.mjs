// Checks the token service of the calls on the stack of docker/ (D30): the
// well-known names ToM, ToM answers /sfu/get for a room of the user, the
// token comes from Meet (its room is a UUID) or from ToM itself (degraded
// mode: the room is the Matrix room id), and a room the user is not in is
// refused. Usage: node scripts/smoke-calls.mjs [user] (default alice,
// password `password`).
const HOMESERVER = 'http://127.0.0.1:8008'
const user = process.argv[2] ?? 'alice'

const json = async (url, init) => {
  const response = await fetch(url, init)
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null }
}
const headers = token => ({
  'content-type': 'application/json',
  ...(token ? { authorization: `Bearer ${token}` } : {})
})

const wellKnown = await json(`${HOMESERVER}/.well-known/matrix/client`)
const focus = wellKnown.body?.['org.matrix.msc4143.rtc_foci']?.find(
  entry => entry.type === 'livekit'
)
console.log('focus     ', focus?.livekit_service_url ?? 'none')
console.log(
  'meet      ',
  JSON.stringify(wellKnown.body?.['app.twake.chat']?.meet ?? null)
)
if (!focus) process.exit(1)

const login = await json(`${HOMESERVER}/_matrix/client/v3/login`, {
  method: 'POST',
  headers: headers(),
  body: JSON.stringify({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user },
    password: 'password'
  })
})
if (login.status !== 200) {
  console.log('login     ', login.status, JSON.stringify(login.body))
  process.exit(1)
}
const token = login.body.access_token
const openid = await json(
  `${HOMESERVER}/_matrix/client/v3/user/${encodeURIComponent(login.body.user_id)}/openid/request_token`,
  { method: 'POST', headers: headers(token), body: '{}' }
)
const rooms = await json(`${HOMESERVER}/_matrix/client/v3/joined_rooms`, {
  headers: headers(token)
})
const room = rooms.body?.joined_rooms?.[0]
if (!room) {
  console.log('no room   ', `${user} is in no room: scripts/seed.mjs first`)
  process.exit(1)
}

const sfu = await json(`${focus.livekit_service_url}/sfu/get`, {
  method: 'POST',
  headers: headers(),
  body: JSON.stringify({ room, openid_token: openid.body, device_id: 'SMOKE' })
})
console.log('sfu/get   ', sfu.status, sfu.body?.url ?? JSON.stringify(sfu.body))
if (sfu.body?.jwt) {
  const claims = JSON.parse(
    Buffer.from(sfu.body.jwt.split('.')[1], 'base64url').toString()
  )
  const minted = claims.video?.room === room ? 'ToM (degraded)' : 'Meet'
  console.log('identity  ', claims.sub)
  console.log('room      ', claims.video?.room, `← ${minted}`)
  console.log('attributes', JSON.stringify(claims.attributes))
}
const refused = await json(`${focus.livekit_service_url}/sfu/get`, {
  method: 'POST',
  headers: headers(),
  body: JSON.stringify({
    room: '!nobody:localhost',
    openid_token: openid.body,
    device_id: 'SMOKE'
  })
})
console.log('not member', refused.status, refused.body?.errcode ?? '')
