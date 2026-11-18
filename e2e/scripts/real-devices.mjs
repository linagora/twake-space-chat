// Test 1 by hand, driven: Alice in a headed Chromium with the REAL camera
// and microphone of this Mac, Bob in a Chromium with fake devices. Bob
// calls; Alice is rung, answers, turns her camera on; both are left in the
// call for a minute to look at. Run from e2e/: node scripts/real-devices.mjs <app url>
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

import { chromium } from 'playwright-core'

const [baseUrl] = process.argv.slice(2)
const HS = 'http://127.0.0.1:8008'
const log = (...parts) =>
  console.log(new Date().toISOString().slice(11, 19), ...parts)
const json = async (url, init) => (await fetch(url, init)).json()
const loginAs = user =>
  json(`${HS}/_matrix/client/v3/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user },
      password: 'password'
    })
  })
const alice = await loginAs('alice')
const bob = await loginAs('bob')
const aliceAuth = {
  authorization: `Bearer ${alice.access_token}`,
  'content-type': 'application/json'
}
const created = await json(`${HS}/_matrix/client/v3/createRoom`, {
  method: 'POST',
  headers: aliceAuth,
  body: JSON.stringify({
    name: `Real devices ${new Date().toLocaleTimeString()}`,
    invite: ['@bob:localhost'],
    power_level_content_override: {
      events: { 'org.matrix.msc3401.call.member': 0 }
    }
  })
})
const roomId = created.room_id
await fetch(`${HS}/_matrix/client/v3/join/${encodeURIComponent(roomId)}`, {
  method: 'POST',
  headers: {
    authorization: `Bearer ${bob.access_token}`,
    'content-type': 'application/json'
  },
  body: '{}'
})

// Alice: real devices, headed, permissions granted to the page
const browser = await chromium.launch({
  headless: false,
  args: ['--window-size=1280,900']
})
const context = await browser.newContext({
  viewport: { width: 1280, height: 860 },
  locale: 'en-US',
  permissions: ['camera', 'microphone']
})
const page = await context.newPage()
await page.goto(baseUrl)
// The app goes straight to the SSO; the welcome page shows only after a sign-out
const signInButton = page.getByTestId('sign-in')
const emailField = page.getByLabel('Email Address')
await signInButton.or(emailField).first().waitFor({ timeout: 30_000 })
if (await signInButton.isVisible()) await signInButton.click()
await page.getByLabel('Email Address').fill('alice@twake.test')
await page.getByLabel('Password').fill('password')
await page.getByRole('button', { name: 'Login' }).click()
await page.getByTestId('room-list').waitFor({ timeout: 120_000 })
log('alice signed in (real camera and microphone)')

// Bob calls, with fake devices (the e2e script)
const child = spawn(
  process.execPath,
  ['tests/bob-in-a-call.mjs', baseUrl, roomId, 'bob'],
  { stdio: ['ignore', 'pipe', 'inherit'] }
)
await new Promise((resolve, reject) => {
  createInterface({ input: child.stdout }).on('line', line => {
    if (line === 'JOINED') resolve()
    if (line.startsWith('FAILED')) reject(new Error(line))
  })
})
log('bob started the call')

await page.getByTestId('incoming-call').waitFor({ timeout: 30_000 })
log('alice is rung')
await page.getByTestId('answer-call').click()
await page.getByTestId('call-stage').waitFor({ timeout: 60_000 })
log('alice answered: in the call with the real microphone')
await page.getByTestId('call-camera').click()
const ownVideo = async () =>
  page.evaluate(() => {
    const tile = [
      ...document.querySelectorAll('[data-testid="call-tile"]')
    ].find(t => t.textContent?.startsWith('You'))
    const video = tile?.querySelector('video')
    return video ? { width: video.videoWidth, height: video.videoHeight } : null
  })
let own = null
for (let i = 0; i < 30 && !(own && own.width > 0); i += 1) {
  own = await ownVideo()
  await new Promise(resolve => setTimeout(resolve, 1000))
}
log('alice own camera frames:', JSON.stringify(own))
const mic = await page.evaluate(() =>
  document
    .querySelector('[data-testid="call-microphone"]')
    ?.getAttribute('aria-pressed')
)
log('alice microphone on:', mic)
await page.screenshot({ path: '/tmp/real-devices.png' })
log(
  'screenshot /tmp/real-devices.png — the call stays open 60 s, look at the window'
)
await new Promise(resolve => setTimeout(resolve, 60_000))
child.kill('SIGTERM')
await browser.close()
