#!/usr/bin/env node
/* eslint-disable no-console -- a command line tool: its output is the report */
// Gives the public rooms that existed before the module twake_public_rooms
// their m.room.server_acl (DECISION.md D543). Dry run by default; `--apply`
// sends it.
//
//   SYNAPSE_URL=https://matrix.example.com ADMIN_TOKEN=… \
//   SERVER_NAME=example.com node close-public-rooms.mjs [--apply]
//
// A room with a member of another server is listed and left as it is: the ACL
// would silence that member, which someone decides. The ACL comes from a local
// member who may send it, through a short token of the admin API (no device),
// logged out at the end. A user of an application service has no such token:
// its `as_token` acts for it, AS_TOKENS='{"@bridge:example.com":"<as_token>"}'.

const { SYNAPSE_URL, ADMIN_TOKEN, SERVER_NAME } = process.env
const apply = process.argv.includes('--apply')
const asTokens = JSON.parse(process.env.AS_TOKENS ?? '{}')
if (!SYNAPSE_URL || !ADMIN_TOKEN || !SERVER_NAME) {
  console.error('SYNAPSE_URL, ADMIN_TOKEN and SERVER_NAME are required')
  process.exit(2)
}
const isLocal = user => user.endsWith(`:${SERVER_NAME}`)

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

/** Why the room stays as it is, or the local member who sends the ACL. */
function decide(state) {
  const of = type => state.filter(event => event.type === type)
  const create = of('m.room.create')[0]
  if (!create || !isLocal(create.sender)) return { skip: 'made_elsewhere' }
  const acl = of('m.room.server_acl')[0]?.content
  if (acl?.allow?.length === 1 && acl.allow[0] === SERVER_NAME) {
    return { skip: 'already_closed' }
  }
  const joined = of('m.room.member')
    .filter(event => event.content?.membership === 'join')
    .map(event => event.state_key)
  const outsiders = joined.filter(user => !isLocal(user))
  if (outsiders.length > 0) return { skip: 'has_outsiders', outsiders }
  const levels = of('m.room.power_levels')[0]?.content ?? {}
  const needed =
    levels.events?.['m.room.server_acl'] ?? levels.state_default ?? 50
  const creators = [
    create.sender,
    ...(create.content?.additional_creators ?? [])
  ]
  const levelOf = user =>
    creators.includes(user) ? Infinity : (levels.users?.[user] ?? 0)
  const sender = joined
    .filter(user => levelOf(user) >= needed)
    .sort((a, b) =>
      levelOf(a) === levelOf(b) ? 0 : levelOf(b) - levelOf(a)
    )[0]
  return sender ? { sender } : { skip: 'no_sender' }
}

async function main() {
  const tokens = new Map()
  const counts = {}
  let from = 0
  try {
    for (;;) {
      const page = await call(`/_synapse/admin/v1/rooms?limit=100&from=${from}`)
      for (const { room_id: roomId, join_rules: rule } of page.rooms) {
        if (rule !== 'public') continue
        const { state } = await call(
          `/_synapse/admin/v1/rooms/${encodeURIComponent(roomId)}/state`
        )
        const { skip, sender, outsiders } = decide(state)
        let outcome = skip ?? (apply ? 'closed' : 'to_close')
        if (!skip && apply) {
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
              `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.server_acl${as}`,
              {
                token: asToken ?? tokens.get(sender),
                method: 'PUT',
                body: {
                  allow: [SERVER_NAME],
                  deny: [],
                  allow_ip_literals: false
                }
              }
            )
          } catch (err) {
            outcome = 'failed'
            console.warn(roomId, err.message)
          }
        }
        counts[outcome] = (counts[outcome] ?? 0) + 1
        // Ids only: never a name or a message
        console.info(roomId, outcome, sender ?? outsiders?.join(',') ?? '')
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
