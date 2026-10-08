#!/usr/bin/env node
/* eslint-disable no-console -- a command line tool: its output is the report */
// Invites the listener of the assistant suggestions to the rooms that existed
// before the module twake_channel_listener (DECISION.md D113). Dry run by
// default; `--apply` invites.
//
//   SYNAPSE_URL=https://matrix.example.com ADMIN_TOKEN=… \
//   LISTENER=@twake-assistant:example.com node invite-listener.mjs [--apply]
//
// Only a room in the clear that is surely a channel: never an encrypted room,
// a direct conversation, a room of two people outside a space, nor a room
// whose members already turned the listener off (any membership of it).
// Nobody outside a room may invite: the invitation comes from a local member
// who may invite, through a short token of the admin API (no device), that
// is logged out at the end. A user of an application service (the bridge of
// Twake Space) has no such token: its service's `as_token` acts for it,
// given as AS_TOKENS='{"@bridge:example.com":"<as_token>"}'.

const { SYNAPSE_URL, ADMIN_TOKEN, LISTENER } = process.env
const apply = process.argv.includes('--apply')
const asTokens = JSON.parse(process.env.AS_TOKENS ?? '{}')
if (!SYNAPSE_URL || !ADMIN_TOKEN || !LISTENER?.startsWith('@')) {
  console.error('SYNAPSE_URL, ADMIN_TOKEN and LISTENER are required')
  process.exit(2)
}
const serverName = LISTENER.slice(LISTENER.indexOf(':') + 1)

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

/** Why the listener stays out of a room, or the local member who invites it. */
function decide(state, listener, serverName) {
  const of = type => state.filter(event => event.type === type)
  if (of('m.room.encryption').length > 0) return { skip: 'encrypted' }
  const members = of('m.room.member')
  if (members.some(event => event.state_key === listener)) {
    return { skip: 'listener_known' }
  }
  const create = of('m.room.create')[0]
  if (
    members.some(event => event.content?.is_direct === true) ||
    (create?.content?.additional_creators ?? []).length > 0
  ) {
    return { skip: 'direct' }
  }
  const joined = members.filter(event => event.content?.membership === 'join')
  const isChannel =
    create?.content?.type === 'm.space' ||
    of('m.space.parent').length > 0 ||
    joined.length >= 3
  if (!isChannel) return { skip: 'maybe_direct' }
  const levels = of('m.room.power_levels')[0]?.content ?? {}
  const levelOf = user => levels.users?.[user] ?? levels.users_default ?? 0
  // ponytail: room versions 12+ give creators infinite power; the creator
  // comes first among equals, which covers them
  const creator = create?.sender
  const locals = members
    .filter(event => ['join', 'invite'].includes(event.content?.membership))
    .map(event => event.state_key)
    .filter(user => user.endsWith(`:${serverName}`))
  const inviter = joined
    .map(event => event.state_key)
    .filter(user => user.endsWith(`:${serverName}`))
    .filter(user => levelOf(user) >= (levels.invite ?? 0) || user === creator)
    .sort(
      (a, b) => (b === creator) - (a === creator) || levelOf(b) - levelOf(a)
    )[0]
  return inviter ? { inviter, locals } : { skip: 'no_inviter' }
}

async function main() {
  // A dry run lists the rooms before the harness made its listener
  const listener = call(
    `/_synapse/admin/v2/users/${encodeURIComponent(LISTENER)}`
  )
  if (apply) await listener
  else
    await listener.catch(() => console.warn(`${LISTENER} does not exist yet`))
  const tokens = new Map()
  // The direct rooms of each local member, from its m.direct: once joined, a
  // member event no longer carries is_direct
  const directs = new Map()
  async function isDirect(roomId, users) {
    for (const user of users) {
      if (!directs.has(user)) {
        // The sender of an application service has no account: no m.direct
        const data = await call(
          `/_synapse/admin/v1/users/${encodeURIComponent(user)}/accountdata`
        ).catch(err => {
          if (err.message.endsWith(': 404')) return null
          throw err
        })
        const direct = data?.account_data.global['m.direct'] ?? {}
        directs.set(user, new Set(Object.values(direct).flat()))
      }
      if (directs.get(user).has(roomId)) return true
    }
    return false
  }
  const counts = {}
  let from = 0
  try {
    for (;;) {
      const page = await call(`/_synapse/admin/v1/rooms?limit=100&from=${from}`)
      for (const { room_id: roomId, encryption } of page.rooms) {
        const { state } = encryption
          ? { state: [{ type: 'm.room.encryption' }] }
          : await call(
              `/_synapse/admin/v1/rooms/${encodeURIComponent(roomId)}/state`
            )
        const decided = decide(state, LISTENER, serverName)
        const { inviter } = decided
        const skip =
          decided.skip ??
          ((await isDirect(roomId, decided.locals)) ? 'direct' : undefined)
        let outcome = skip ?? (apply ? 'invited' : 'to_invite')
        if (!skip && apply) {
          // One room that fails is reported, never the end of the run
          try {
            const asToken = asTokens[inviter]
            if (!asToken && !tokens.has(inviter)) {
              const { access_token: token } = await call(
                `/_synapse/admin/v1/users/${encodeURIComponent(inviter)}/login`,
                {
                  method: 'POST',
                  body: { valid_until_ms: Date.now() + 600_000 }
                }
              )
              tokens.set(inviter, token)
            }
            const as = asToken ? `?user_id=${encodeURIComponent(inviter)}` : ''
            await call(
              `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/invite${as}`,
              {
                token: asToken ?? tokens.get(inviter),
                method: 'POST',
                body: {
                  user_id: LISTENER,
                  reason: 'Assistant suggestions (D113)'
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
        console.info(roomId, outcome, inviter ?? '')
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
