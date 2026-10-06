// What Hermes does not do itself: announce its commands in every room it is
// in (MSC4332, `org.matrix.msc4332.commands`, state key its own id), so that
// the composer of Chat offers them after « / ». Watches the sync of the bot
// and writes the state in each room it joins. Runs until killed.
const HOMESERVER = 'http://127.0.0.1:8008'
const COMMANDS = [
  ['help', 'What I can do'],
  ['status', 'Where I am and what I run on'],
  ['new', 'Start a fresh conversation'],
  ['model', 'Which model answers'],
  ['usage', 'What this conversation cost']
].map(([syntax, body]) => ({
  syntax,
  description: { 'm.text': [{ body }] }
}))

const call = async (method, path, token, body) => {
  const response = await fetch(HOMESERVER + path, {
    method,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`
    },
    body: body && JSON.stringify(body)
  })
  if (!response.ok) throw new Error(`${path} ${String(response.status)}`)
  return response.json()
}

const login = await fetch(`${HOMESERVER}/_matrix/client/v3/login`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: 'hermes_demo' },
    password: 'hermes-demo-password',
    device_id: 'HERMESCMDS',
    initial_device_display_name: 'Hermes commands (e2e)'
  })
}).then(r => r.json())
const token = login.access_token
const userId = login.user_id
const announced = new Set()

// Rooms where the state was refused: said once, tried again each round
const refused = new Set()
const announce = async roomId => {
  if (announced.has(roomId)) return
  try {
    await call(
      'PUT',
      `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/org.matrix.msc4332.commands/${encodeURIComponent(userId)}`,
      token,
      { commands: COMMANDS }
    )
    announced.add(roomId)
    refused.delete(roomId)
    process.stdout.write(`announced in ${roomId}\n`)
  } catch (error) {
    // Not allowed (a room not created by the app): said once, tried again
    // each round in case the power levels change
    if (!refused.has(roomId)) {
      refused.add(roomId)
      process.stdout.write(`${roomId}: not allowed yet (${String(error)})\n`)
    }
  }
}

// Rooms joined, announced or not yet (a room may refuse it at first)
const joined = new Set()
let since = ''
for (;;) {
  // Short syncs: a new room gets its commands within seconds
  const sync = await call(
    'GET',
    `/_matrix/client/v3/sync?timeout=5000${since ? `&since=${since}` : ''}`,
    token
  )
  since = sync.next_batch
  for (const roomId of Object.keys(sync.rooms?.join ?? {})) joined.add(roomId)
  for (const roomId of joined) await announce(roomId)
}
