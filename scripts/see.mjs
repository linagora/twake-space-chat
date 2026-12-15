#!/usr/bin/env node
/* eslint-disable no-console -- a CLI tool reports on the console */
// Opens a screen of the app as a seeded user of the e2e stack, writes a PNG
// and prints the console and page errors. The stack (e2e/scripts/start.sh) and
// the app (E2E_APP_URL, default http://127.0.0.1:3100: the OIDC return breaks
// on another port) must be up; `cd e2e && npm ci` once for playwright-core.
import { createRequire } from 'node:module'
import { parseArgs } from 'node:util'

const HELP = `Usage: node scripts/see.mjs --as alice --route <route> [--width 1280] [--height 800] [--theme light|dark] [--out shot.png]
A /rooms/<x> route takes a room id or a room name (part of it): /rooms/Child project 1

Route map (seed: e2e/scripts/seed.mjs, users alice and bob, password "password")
  Settings             /settings, /settings/appearance, /settings/notifications
  Room, with a thread  /rooms/Child project 1 (alice and bob; ?thread=<event id> opens it)
  Space                /rooms/B2B Admin Panel (its channel: Child project 1)
  Direct room          /rooms/Bob (bob writes to alice; run as alice)
  Activity, Contacts   /activity, /contacts
  Create               /new, /new/group
  Embedded frame       /embed/rooms/<space name>
  No room open         /`

const { values: o } = parseArgs({
  options: {
    as: { type: 'string', default: 'alice' },
    route: { type: 'string', default: '/' },
    width: { type: 'string', default: '1280' },
    height: { type: 'string', default: '800' },
    theme: { type: 'string', default: 'light' },
    out: { type: 'string', default: 'see.png' },
    help: { type: 'boolean' }
  }
})
if (o.help) {
  console.log(HELP)
  process.exit(0)
}

const { chromium } = createRequire(import.meta.url)(
  new URL('../e2e/node_modules/playwright-core', import.meta.url).pathname
)
const app = process.env.E2E_APP_URL ?? 'http://127.0.0.1:3100'
const hs = 'http://127.0.0.1:8008'
const api = async (path, init, token) =>
  (
    await fetch(hs + '/_matrix/client/v3' + path, {
      ...init,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`
      }
    })
  ).json()

const login = await (
  await fetch(`${hs}/_matrix/client/v3/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user: o.as },
      password: 'password'
    })
  })
).json()
if (!login.access_token) throw new Error(`Sign-in of ${o.as} failed`)

// A room given by name: the first joined room whose name or members match
let route = o.route
const wanted = /^\/(?:embed\/)?rooms\/([^/?]+)/.exec(route)?.[1]
if (wanted && !decodeURIComponent(wanted).startsWith('!')) {
  const name = decodeURIComponent(wanted).toLowerCase()
  const { joined_rooms: joined } = await api(
    '/joined_rooms',
    {},
    login.access_token
  )
  for (const id of joined) {
    const state = await api(
      `/rooms/${encodeURIComponent(id)}/state`,
      {},
      login.access_token
    )
    const text = state
      .filter(
        e =>
          ['m.room.name', 'm.room.canonical_alias'].includes(e.type) ||
          e.type === 'm.room.member'
      )
      .map(
        e =>
          e.content.name ??
          e.content.alias ??
          e.content.displayname ??
          e.state_key
      )
      .join(' ')
      .toLowerCase()
    if (text.includes(name)) {
      route = route.replace(wanted, encodeURIComponent(id))
      break
    }
  }
}

// The Chromium of this playwright-core, else the installed Chrome
const browser = await chromium
  .launch()
  .catch(() => chromium.launch({ channel: 'chrome' }))
const page = await (
  await browser.newContext({
    locale: 'en-US',
    viewport: { width: +o.width, height: +o.height },
    colorScheme: o.theme === 'dark' ? 'dark' : 'light'
  })
).newPage()
const problems = []
page.on(
  'console',
  m =>
    m.type() === 'error' &&
    problems.push(`console: ${m.text()} ${m.location().url ?? ''}`.trim())
)
page.on('pageerror', e => problems.push(`pageerror: ${e.message}`))

// The session as the app keeps it (sealed in IndexedDB, D72), as in
// e2e/tests/bob-in-the-app.mjs: quicker than the SSO
await page.goto(new URL('/embed/overlay.html', app).href)
await page.evaluate(
  async ({ session, theme }) => {
    localStorage.setItem(
      'twake-chat.personalized',
      JSON.stringify([
        'density',
        'order',
        'theme',
        'seen-style',
        'composer',
        'align'
      ])
    )
    localStorage.setItem('twake-chat.local-theme', theme)
    // The prompt to turn notifications on would cover the screen
    localStorage.setItem(
      'twake-chat.notification-prompt-snoozed',
      String(Date.now() + 864e5)
    )
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('twake-chat-session', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('session')
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    const key = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    )
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const data = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(JSON.stringify(session))
    )
    await new Promise((resolve, reject) => {
      const store = db
        .transaction('session', 'readwrite')
        .objectStore('session')
      store.put(key, 'key')
      store.put({ iv, data }, `session:${session.homeserverUrl}`)
      store.transaction.oncomplete = resolve
      store.transaction.onerror = () => reject(store.transaction.error)
    })
  },
  {
    theme: o.theme,
    session: {
      homeserverUrl: hs,
      userId: login.user_id,
      deviceId: login.device_id,
      accessToken: login.access_token
    }
  }
)
await page.goto(new URL(route, app).href)
// Settled: no spinner left, then a beat for the last paint
await page
  .waitForSelector('[role="progressbar"]', {
    state: 'detached',
    timeout: 60_000
  })
  .catch(() => problems.push('still a spinner after 60 s'))
await page.waitForTimeout(2000)
await page.screenshot({ path: o.out })
// A sign-in page is no proof of the screen asked for: the app sent the
// browser to its SSO (another origin) or to its own /login
const landed = new URL(page.url())
const signedOut =
  landed.origin !== new URL(app).origin || landed.pathname.startsWith('/login')
await browser.close()
if (signedOut) {
  console.error(
    `not signed in: the page ended on ${landed.href}, not on ${route} (is the app run with the env of e2e/e2e.config.ts?)`
  )
  process.exit(1)
}
console.log(
  `screenshot: ${new URL(o.out, `file://${process.cwd()}/`).pathname}`
)
console.log(
  problems.length
    ? `errors (${problems.length}):\n${problems.join('\n')}`
    : 'no console or page errors'
)
