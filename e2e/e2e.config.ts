import { web } from '@e2e-dev/web'
import { createOpenRouter } from '@openrouter/ai-sdk-provider'
import type { E2EConfig } from 'e2e'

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
      engine: web({
        initScripts: [
          { path: 'node_modules/axe-core/axe.min.js' },
          { path: 'tests/csp-watch.js' },
          { path: 'tests/fake-media.js' }
        ]
      }),
      app: process.env.E2E_APP_URL
        ? { url: process.env.E2E_APP_URL }
        : {
            url: 'http://127.0.0.1:3100',
            command: {
              executable: 'npm',
              args: ['--prefix', '..', 'run', 'dev'],
              env: {
                NODE_OPTIONS: '--max-old-space-size=6144',
                HOST: '127.0.0.1',
                PORT: '3100',
                HOMESERVER_URL: 'http://127.0.0.1:8008',
                TWAKE_SPACE_URL: 'http://127.0.0.1:3100/',
                TWAKE_MAIL_URL: 'https://mail.twake.test',
                TWAKE_CALENDAR_URL: 'https://calendar.twake.test',
                PUBLIC_PAGES_URL: 'http://127.0.0.1:3003',
                PUSH_GATEWAY_URL: 'http://127.0.0.1:9/_matrix/push/v1/notify'
              },
              log: '.e2e/logs/app.log'
            }
          }
    }
  ],
  workers: 2,
  assertionTimeout: 15_000,
  credentials: {
    alice: { username: 'alice@twake.test', password: 'password' },
    bob: { username: 'bob@twake.test', password: 'password' },
    dana: { username: 'dana@twake.test', password: 'password' },
    erin: { username: 'erin@twake.test', password: 'password' },
    perf: { username: 'perf@twake.test', password: 'password' },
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
