// What Hermes does not do itself: announce its commands in every room it is
// in (MSC4332, `org.matrix.msc4332.commands`, state key its own id), so that
// the composer of Chat offers them after « / ». For the demo bot
// (@hermes_demo) and for every assistant ToM provisioned on this stack (its
// profile in .data/hermes/profiles, ToM no longer announces, ToM-Server#23).
// Writes the state in each room they join. Runs until killed.
import { existsSync, readdirSync, readFileSync } from 'node:fs'

const HOMESERVER = 'http://127.0.0.1:8008'
const PROFILES = new URL('../.data/hermes/profiles/', import.meta.url).pathname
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

/** The assistants ToM provisioned: the Matrix account of each Hermes profile. */
const profiles = () =>
  existsSync(PROFILES)
    ? readdirSync(PROFILES).flatMap(name => {
        const env = `${PROFILES}${name}/.env`
        if (!existsSync(env)) return []
        const values = Object.fromEntries(
          readFileSync(env, 'utf8')
            .split('\n')
            .filter(line => line.includes('=') && !line.startsWith('#'))
            .map(line => [
              line.slice(0, line.indexOf('=')),
              line.slice(line.indexOf('=') + 1)
            ])
        )
        return values.MATRIX_USER_ID && values.MATRIX_ACCESS_TOKEN
          ? [
              {
                userId: values.MATRIX_USER_ID,
                token: values.MATRIX_ACCESS_TOKEN
              }
            ]
          : []
      })
    : []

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

// ponytail: polls joined_rooms of each bot every 5 s; local e2e stack only,
// a handful of bots and rooms
for (;;) {
  for (const bot of [demo, ...profiles()]) {
    try {
      const { joined_rooms: rooms } = await call(
        'GET',
        '/_matrix/client/v3/joined_rooms',
        bot.token
      )
      for (const roomId of rooms) await announce(bot, roomId)
    } catch (error) {
      process.stdout.write(`${bot.userId}: ${String(error)}\n`)
    }
  }
  await new Promise(resolve => setTimeout(resolve, 5_000))
}
