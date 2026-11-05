import { web } from '@e2e-dev/web'
import { createOpenRouter } from '@openrouter/ai-sdk-provider'
import type { E2EConfig } from 'e2e'

// The model behind the agent steps (DECISION.md D9): kimi-k3 on the AI API of
// Linagora, an OpenAI-compatible endpoint. The key comes from the environment,
// or from the untracked `.env` next to this file; OPENROUTER_BASE_URL and
// E2E_AGENT_MODEL point the steps elsewhere. Steps without `agent.*` need none.
try {
  process.loadEnvFile(new URL('.env', import.meta.url))
} catch {
  // No .env: the environment decides
}
const openrouter = createOpenRouter({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseURL: process.env.OPENROUTER_BASE_URL || 'https://ai-api.linagora.com/v1'
})

export default {
  targets: [
    {
      // axe-core in every page: each test ends with an accessibility check
      // (tests/a11y.ts, phase 8)
      engine: web({
        initScripts: [
          { path: 'node_modules/axe-core/axe.min.js' },
          { path: 'tests/csp-watch.js' },
          { path: 'tests/fake-media.js' }
        ]
      }),
      // E2E_APP_URL: an app already running, the production image of
      // scripts/e2e-image.sh; otherwise the dev server below
      app: process.env.E2E_APP_URL
        ? { url: process.env.E2E_APP_URL }
        : {
            // Port 3100: the usual 3000 stays free for a developer's own session
            url: 'http://127.0.0.1:3100',
            command: {
              executable: 'npm',
              args: ['--prefix', '..', 'run', 'dev'],
              // The app talks to the local stack of docker/ (scripts/start.sh)
              env: {
                // The dev server outgrew the default heap over two full runs
                NODE_OPTIONS: '--max-old-space-size=6144',
                HOST: '127.0.0.1',
                PORT: '3100',
                HOMESERVER_URL: 'http://127.0.0.1:8008',
                // Twake Space frames /embed/ (D39): the fake page of the tests is this origin
                TWAKE_SPACE_URL: 'http://127.0.0.1:3100/',
                // « Send an e-mail » of a profile opens there (never loaded)
                TWAKE_MAIL_URL: 'https://mail.twake.test',
                // « Schedule a meeting » of a room opens there (never loaded)
                TWAKE_CALENDAR_URL: 'https://calendar.twake.test',
                // The public pages, served by ToM (D112), docker-compose.yaml
                PUBLIC_PAGES_URL: 'http://127.0.0.1:3003',
                // Never the production gateway: nothing listens on port 9
                PUSH_GATEWAY_URL: 'http://127.0.0.1:9/_matrix/push/v1/notify'
              },
              log: '.e2e/logs/app.log'
            }
          }
    }
  ],
  // Two at a time: the whole stack (Synapse, ToM, LiveKit, the dev server)
  // runs on the same machine, and half the cores overloaded it into timeouts
  workers: 2,
  // A room just created through the API needs a sliding sync round trip
  // before it opens: 5 s, the default, is too short beside the whole stack
  assertionTimeout: 15_000,
  // The accounts of the local stack (e2e/docker/dex and ldap): test values
  credentials: {
    alice: { username: 'alice@twake.test', password: 'password' },
    // The user who activates their assistant (tests/assistant.e2e.ts)
    bob: { username: 'bob@twake.test', password: 'password' },
    // The owner of the real assistant (tests/assistant.e2e.ts)
    dana: { username: 'dana@twake.test', password: 'password' },
    // Whose « Do not disturb » (the master push rule of the account) the
    // tests switch: no other test signs in as her, so none is silenced (D652)
    erin: { username: 'erin@twake.test', password: 'password' },
    // The large account of tests/perf-large.e2e.ts (scripts/seed-large.mjs)
    perf: { username: 'perf@twake.test', password: 'password' },
    // An account no device nor key can unlock (tests/stranded-identity.mjs)
    stranded: { username: 'stranded@twake.test', password: 'password' }
  },
  agents: {
    default: {
      model: openrouter(process.env.E2E_AGENT_MODEL || 'kimi-k3'),
      system:
        'You are a thorough QA agent testing Twake Chat, a Matrix chat client. Verify every outcome on screen.'
    }
  }
} satisfies E2EConfig
