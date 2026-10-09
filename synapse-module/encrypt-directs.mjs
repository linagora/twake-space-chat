#!/usr/bin/env node
/* eslint-disable no-console -- a command line tool: its output is the report */
// Turns on the encryption of the direct conversations created in the clear
// before the module encrypted them (DECISION.md D140). Dry run by default;
// `--apply` encrypts, which cannot be undone.
//
//   SYNAPSE_URL=https://matrix.example.com ADMIN_TOKEN=… \
//   node encrypt-directs.mjs [--apply]
//
// Only a room that is surely a direct conversation: in the m.direct of one
// of its local members. The encryption is turned on by a local member who
// may, through a short token of the admin API (no device), logged out at the
// end, or by the as_token of its service for a user of an application
// service (AS_TOKENS='{"@bridge:example.com":"<as_token>"}').

const { SYNAPSE_URL, ADMIN_TOKEN } = process.env
const apply = process.argv.includes('--apply')
const asTokens = JSON.parse(process.env.AS_TOKENS ?? '{}')
if (!SYNAPSE_URL || !ADMIN_TOKEN) {
  console.error('SYNAPSE_URL and ADMIN_TOKEN are required')
  process.exit(2)
}

async function call(path, { token = ADMIN_TOKEN, method = 'GET', body } = {}) {
  const response = await fetch(new URL(path, SYNAPSE_URL), {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body ? { 'content-type': 'application/json' } : {})
    },
    body: body && JSON.stringify(body)
  })
  if (!response.ok) {
    throw new Error(`${method} ${path.split('?')[0]}: ${response.status}`)
  }
  return response.json()
}

/** The local member who may turn the encryption on, joined members only. */
function senderOf(state, serverName) {
  const of = type => state.filter(event => event.type === type)
  const levels = of('m.room.power_levels')[0]?.content ?? {}
  const needed =
    levels.events?.['m.room.encryption'] ?? levels.state_default ?? 50
  const levelOf = user => levels.users?.[user] ?? levels.users_default ?? 0
  const creator = of('m.room.create')[0]?.sender
  return of('m.room.member')
    .filter(event => event.content?.membership === 'join')
    .map(event => event.state_key)
    .filter(user => user.endsWith(`:${serverName}`))
    .filter(user => levelOf(user) >= needed || user === creator)
    .sort((a, b) => levelOf(b) - levelOf(a))[0]
}

async function main() {
  // The homeserver of the admin: its users are the local ones
  const { user_id: admin } = await call('/_matrix/client/v3/account/whoami')
  const serverName = admin.slice(admin.indexOf(':') + 1)
  const tokens = new Map()
  const directs = new Map()
  async function directRoomsOf(user) {
    if (!directs.has(user)) {
      const data = await call(
        `/_synapse/admin/v1/users/${encodeURIComponent(user)}/accountdata`
      ).catch(err => {
        if (err.message.endsWith(': 404')) return null
        throw err
      })
      const direct = data?.account_data.global['m.direct'] ?? {}
      directs.set(user, new Set(Object.values(direct).flat()))
    }
    return directs.get(user)
  }
  const counts = {}
  let from = 0
  try {
    for (;;) {
      const page = await call(`/_synapse/admin/v1/rooms?limit=100&from=${from}`)
      for (const { room_id: roomId, encryption } of page.rooms) {
        if (encryption) continue
        const { state } = await call(
          `/_synapse/admin/v1/rooms/${encodeURIComponent(roomId)}/state`
        )
        const locals = state
          .filter(
            event =>
              event.type === 'm.room.member' &&
              event.content?.membership === 'join' &&
              event.state_key.endsWith(`:${serverName}`)
          )
          .map(event => event.state_key)
        let isDirect = false
        for (const user of locals) {
          if ((await directRoomsOf(user)).has(roomId)) isDirect = true
        }
        if (!isDirect) continue
        const sender = senderOf(state, serverName)
        let outcome = !sender ? 'no_sender' : apply ? 'encrypted' : 'to_encrypt'
        if (sender && apply) {
          // One room that fails is reported, never the end of the run
          try {
            const asToken = asTokens[sender]
            if (!asToken && !tokens.has(sender)) {
              const { access_token: token } = await call(
                `/_synapse/admin/v1/users/${encodeURIComponent(sender)}/login`,
                {
                  method: 'POST',
                  body: { valid_until_ms: Date.now() + 600_000 }
                }
              )
              tokens.set(sender, token)
            }
            const as = asToken ? `?user_id=${encodeURIComponent(sender)}` : ''
            await call(
              `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.encryption/${as}`,
              {
                token: asToken ?? tokens.get(sender),
                method: 'PUT',
                body: { algorithm: 'm.megolm.v1.aes-sha2' }
              }
            )
          } catch (err) {
            outcome = 'failed'
            console.warn(roomId, err.message)
          }
        }
        counts[outcome] = (counts[outcome] ?? 0) + 1
        // Ids only: never a name or a message
        console.info(roomId, outcome, sender ?? '')
      }
      if (page.next_batch === undefined) break
      from = page.next_batch
    }
  } finally {
    for (const token of tokens.values()) {
      await call('/_matrix/client/v3/logout', {
        token,
        method: 'POST',
        body: {}
      }).catch(() => {})
    }
  }
  console.info(JSON.stringify(counts))
}

await main()
