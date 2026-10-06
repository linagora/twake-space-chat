// A fresh room per test that writes, through the client API of the stack:
// the demo data stays as seeded, whatever the number of runs.
const HOMESERVER = 'http://127.0.0.1:8008'

async function call(
  method: string,
  path: string,
  token: string | null,
  body?: unknown
): Promise<Record<string, unknown>> {
  const response = await fetch(HOMESERVER + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` })
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const json = (await response.json()) as Record<string, unknown>
  if (!response.ok) throw new Error(`${path} ${JSON.stringify(json)}`)
  return json
}

export async function login(user: string): Promise<string> {
  const json = await call('POST', '/_matrix/client/v3/login', null, {
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user },
    password: 'password'
  })
  return json.access_token as string
}

let sequence = 0
async function send(
  token: string,
  roomId: string,
  body: string,
  threadId?: string
): Promise<string> {
  sequence += 1
  const json = await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/e2e${String(Date.now())}${String(sequence)}`,
    token,
    {
      msgtype: 'm.text',
      body,
      ...(threadId && {
        'm.relates_to': { rel_type: 'm.thread', event_id: threadId }
      })
    }
  )
  return json.event_id as string
}

/**
 * A room of alice and bob named `name`, where bob said `rootText`, with
 * `replies` from bob in its thread when there are any.
 */
export async function createRoom(
  name: string,
  rootText: string,
  replies: readonly string[] = []
): Promise<string> {
  const alice = await login('alice')
  const bob = await login('bob')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', alice, {
      name,
      invite: ['@bob:localhost'],
      // As the app creates rooms: everyone may join a call (phase 7), and a
      // bot may announce its commands (MSC4332)
      power_level_content_override: {
        events: {
          'org.matrix.msc3401.call.member': 0,
          'org.matrix.msc4332.commands': 0,
          'm.bot.commands': 0
        }
      }
    })
  ).room_id as string
  await call(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
    bob,
    {}
  )
  const rootId = await send(bob, roomId, rootText)
  for (const reply of replies) await send(bob, roomId, reply, rootId)
  return roomId
}

/**
 * Bob announces commands in the room, as a bot does (MSC4332, unstable
 * prefix): the composer offers them after « / ».
 */
export async function bobAnnouncesCommands(
  roomId: string,
  commands: readonly { syntax: string; description: string }[]
): Promise<void> {
  const bob = await login('bob')
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/org.matrix.msc4332.commands/${encodeURIComponent('@bob:localhost')}`,
    bob,
    {
      commands: commands.map(command => ({
        syntax: command.syntax,
        description: { 'm.text': [{ body: command.description }] }
      }))
    }
  )
}

/** The last message of the room as bob reads it, with its whole content. */
export async function bobReadsLastContent(
  roomId: string
): Promise<Record<string, unknown>> {
  const bob = await login('bob')
  const page = await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=1`,
    bob
  )
  const [event] = page.chunk as { content: Record<string, unknown> }[]
  return event?.content ?? {}
}

/** Bob types in the room for `timeoutMs`, as his client would say. */
export async function bobTypes(
  roomId: string,
  timeoutMs = 30_000
): Promise<void> {
  const bob = await login('bob')
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/typing/${encodeURIComponent('@bob:localhost')}`,
    bob,
    { typing: true, timeout: timeoutMs }
  )
}

/**
 * The id of the room of alice named `name` (the demo data): the room list
 * shows the most recent rooms first, and the tests keep adding rooms.
 */
export async function findRoomId(
  name: string,
  user = 'alice'
): Promise<string> {
  const token = await login(user)
  const { joined_rooms: rooms } = (await call(
    'GET',
    '/_matrix/client/v3/joined_rooms',
    token
  )) as { joined_rooms: string[] }
  for (const roomId of rooms) {
    const response = await fetch(
      `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.name`,
      { headers: { authorization: `Bearer ${token}` } }
    )
    if (!response.ok) continue
    const { name: roomName } = (await response.json()) as { name?: string }
    if (roomName === name) return roomId
  }
  throw new Error(`No room named ${name}`)
}

const pause = (ms: number): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, ms))

/**
 * Bob waits for an invitation to the room named `name`, joins it and returns
 * its id: what his own client would do.
 */
export async function bobJoinsInvitedRoom(name: string): Promise<string> {
  const bob = await login('bob')
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const sync = await call('GET', '/_matrix/client/v3/sync?timeout=0', bob)
    const invites = ((sync.rooms as Record<string, unknown> | undefined)
      ?.invite ?? {}) as Record<
      string,
      {
        invite_state?: {
          events?: { type: string; content: { name?: string } }[]
        }
      }
    >
    const roomId = Object.entries(invites).find(([, room]) =>
      room.invite_state?.events?.some(
        event => event.type === 'm.room.name' && event.content.name === name
      )
    )?.[0]
    if (roomId) {
      await call(
        'POST',
        `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
        bob,
        {}
      )
      return roomId
    }
    await pause(1000)
  }
  throw new Error(`No invitation to ${name} for bob`)
}

/** Bob writes in the room; the id of his message. */
export async function bobSays(roomId: string, text: string): Promise<string> {
  return send(await login('bob'), roomId, text)
}

/** Bob names alice in the room, as a mention (m.mentions). */
export async function bobMentionsAlice(
  roomId: string,
  text: string
): Promise<string> {
  sequence += 1
  const json = await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/e2e${String(Date.now())}${String(sequence)}`,
    await login('bob'),
    {
      msgtype: 'm.text',
      body: text,
      'm.mentions': { user_ids: ['@alice:localhost'] }
    }
  )
  return json.event_id as string
}

/** The types of the last events of the room, newest first: what the server holds. */
export async function bobReadsEventTypes(roomId: string): Promise<string[]> {
  const bob = await login('bob')
  const page = await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=5`,
    bob
  )
  return ((page.chunk ?? []) as { type: string }[]).map(event => event.type)
}

/** The texts bob can read in the room, newest first. */
export async function bobReads(roomId: string): Promise<string[]> {
  const bob = await login('bob')
  const page = await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=20`,
    bob
  )
  return ((page.chunk ?? []) as { content?: { body?: unknown } }[])
    .map(event => event.content?.body)
    .filter((body): body is string => typeof body === 'string')
}

/** Bob creates a room named `name` and invites alice to it. */
export async function bobInvitesAlice(name: string): Promise<string> {
  const bob = await login('bob')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', bob, {
      name,
      invite: ['@alice:localhost']
    })
  ).room_id as string
  return roomId
}

/**
 * Ends every session of alice on the server, as an administrator removing
 * her devices would: the next request of the app gets M_UNKNOWN_TOKEN.
 */
/** The direct room of alice with a user, from her `m.direct`; null if none. */
export async function aliceDirectRoomWith(
  userId: string
): Promise<string | null> {
  const alice = await login('alice')
  const direct = (await call(
    'GET',
    '/_matrix/client/v3/user/%40alice%3Alocalhost/account_data/m.direct',
    alice
  ).catch(() => ({}))) as Record<string, string[]>
  return direct[userId]?.[0] ?? null
}

export async function endAliceSessions(): Promise<void> {
  const admin = (
    await call('POST', '/_matrix/client/v3/login', null, {
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user: 'tomadmin' },
      password: 'tomadmin-password'
    })
  ).access_token as string
  const user = encodeURIComponent('@alice:localhost')
  const { devices } = (await call(
    'GET',
    `/_synapse/admin/v2/users/${user}/devices`,
    admin
  )) as unknown as { devices: { device_id: string }[] }
  await call('POST', `/_synapse/admin/v2/users/${user}/delete_devices`, admin, {
    devices: devices.map(device => device.device_id)
  })
}

/** Signs alice in on one more device, as another client would; its id. */
export async function newAliceDevice(): Promise<string> {
  const json = await call('POST', '/_matrix/client/v3/login', null, {
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: 'alice' },
    password: 'password',
    initial_device_display_name: 'E2E phone'
  })
  return json.device_id as string
}
