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

async function login(user: string): Promise<string> {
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
      invite: ['@bob:localhost']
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
export async function findRoomId(name: string): Promise<string> {
  const alice = await login('alice')
  const { joined_rooms: rooms } = (await call(
    'GET',
    '/_matrix/client/v3/joined_rooms',
    alice
  )) as { joined_rooms: string[] }
  for (const roomId of rooms) {
    const response = await fetch(
      `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.name`,
      { headers: { authorization: `Bearer ${alice}` } }
    )
    if (!response.ok) continue
    const { name: roomName } = (await response.json()) as { name?: string }
    if (roomName === name) return roomId
  }
  throw new Error(`No room named ${name}`)
}
