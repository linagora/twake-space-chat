// Writes the Hermes profile of the demo bot (DECISION.md D27): the token of
// its Matrix account, the model behind it, and what it may do. Usage:
// OPENROUTER_API_KEY=... node scripts/hermes-env.mjs <hermes data dir>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [dir] = process.argv.slice(2)
if (!dir) throw new Error('Usage: hermes-env.mjs <dir>')
const HOMESERVER = 'http://127.0.0.1:8008'
const key = process.env.OPENROUTER_API_KEY
if (!key) throw new Error('OPENROUTER_API_KEY is not set')
// The model of the bot: the same OpenAI-compatible endpoint as the agent
// steps of e2e.config.ts
const baseUrl =
  process.env.OPENROUTER_BASE_URL || 'https://ai-api.linagora.com/v1'
const model = process.env.E2E_AGENT_MODEL || 'kimi-k3'

const login = await fetch(`${HOMESERVER}/_matrix/client/v3/login`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: 'hermes_demo' },
    password: 'hermes-demo-password',
    // A stable device: the same one across restarts
    device_id: 'HERMESDEMO',
    initial_device_display_name: 'Hermes (e2e)'
  })
})
if (!login.ok) throw new Error(`login ${String(login.status)}`)
const { access_token: token, user_id: userId } = await login.json()

mkdirSync(dir, { recursive: true })
// The container is in the network of Synapse: 127.0.0.1 is the homeserver.
// Anyone may talk to the demo bot (test stack only). E2EE on, with the
// stable device HERMESDEMO that hermes-identity.mjs signs: the direct room
// with the assistant is encrypted (D27).
writeFileSync(
  join(dir, '.env'),
  [
    `MATRIX_HOMESERVER=${HOMESERVER}`,
    `MATRIX_ACCESS_TOKEN=${token}`,
    `MATRIX_USER_ID=${userId}`,
    'MATRIX_DEVICE_ID=HERMESDEMO',
    'MATRIX_ALLOW_ALL_USERS=true',
    'GATEWAY_ALLOW_ALL_USERS=true',
    'MATRIX_E2EE_MODE=optional',
    'MATRIX_REQUIRE_MENTION=false',
    'MATRIX_AUTO_THREAD=false',
    'MATRIX_REACTIONS=false',
    // Somewhere to deliver what it does on its own: without it Hermes asks
    // every chat to type /sethome
    'MATRIX_HOME_CHANNEL=@alice:localhost',
    ''
  ].join('\n'),
  { mode: 0o600 }
)
writeFileSync(
  join(dir, 'config.yaml'),
  [
    'model:',
    '  provider: custom',
    `  base_url: ${baseUrl}`,
    `  api_key: ${key}`,
    `  default: ${model}`,
    '  api_mode: chat_completions',
    'agent:',
    '  max_turns: 8',
    'gateway:',
    '  progress: false',
    // The assistants ToM provisions (D27) are profiles under profiles/: this
    // root gateway serves them all
    '  multiplex_profiles: true',
    ''
  ].join('\n')
)
writeFileSync(
  join(dir, 'SOUL.md'),
  'You are the demo bot of Twake Chat. Answer in one short sentence, in the language of the message. Never run tools.\n'
)
// The container runs as uid 10000 (hermes)
process.stdout.write(`Hermes profile written for ${String(userId)}\n`)
