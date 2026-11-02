// What Hermes does not do itself: announce its commands in every room it is
// in (MSC4332, `org.matrix.msc4332.commands`, state key its own id), so that
// the composer of Chat offers them after « / ». For the demo bot
// (@hermes_demo): writes the state in each room it joins. Runs until killed.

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
const demo = { userId: login.user_id, token: login.access_token }

const announced = new Set()
// Rooms where the state was refused: said once, tried again each round
const refused = new Set()
const announce = async (bot, roomId) => {
  const key = `${bot.userId}|${roomId}`
  if (announced.has(key)) return
  try {
    await call(
      'PUT',
      `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/org.matrix.msc4332.commands/${encodeURIComponent(bot.userId)}`,
      bot.token,
      { commands: COMMANDS }
    )
    announced.add(key)
    refused.delete(key)
    process.stdout.write(`${bot.userId} announced in ${roomId}\n`)
  } catch (error) {
    // Not allowed (a room not created by the app): said once, tried again
    // each round in case the power levels change
    if (!refused.has(key)) {
      refused.add(key)
      process.stdout.write(
        `${bot.userId} in ${roomId}: not allowed yet (${String(error)})\n`
      )
    }
  }
}

// ponytail: polls joined_rooms every 5 s; local e2e stack only, a handful of
// rooms
for (;;) {
  try {
    const { joined_rooms: rooms } = await call(
      'GET',
      '/_matrix/client/v3/joined_rooms',
      demo.token
    )
    for (const roomId of rooms) await announce(demo, roomId)
  } catch (error) {
    process.stdout.write(`${demo.userId}: ${String(error)}\n`)
  }
  await new Promise(resolve => setTimeout(resolve, 5_000))
}
