// Bob, the second person of the call test (calls.e2e.ts), in a process of
// his own: a Chromium with the fake devices of the browser (a tone and a
// test pattern), which the e2e browser cannot have. Prints JOINED once in the
// call, then TILES <n> each second, until killed.
// Usage: node tests/bob-in-a-call.mjs <app url> <room id>
import { chromium } from 'playwright-core'

const [baseUrl, roomId] = process.argv.slice(2)
const browser = await chromium.launch({
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required'
  ]
})
const page = await (
  await browser.newContext({ permissions: ['microphone', 'camera'] })
).newPage()

try {
  // Bob's session, opened through the API and handed to the page as the app
  // keeps it (sessionStorage): quicker than the SSO, which has its own tests
  const homeserverUrl = 'http://127.0.0.1:8008'
  const login = await (
    await fetch(`${homeserverUrl}/_matrix/client/v3/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        type: 'm.login.password',
        identifier: { type: 'm.id.user', user: 'bob' },
        password: 'password'
      })
    })
  ).json()
  const credentials = {
    homeserverUrl,
    userId: login.user_id,
    deviceId: login.device_id,
    accessToken: login.access_token
  }
  await page.addInitScript(
    ([key, value]) => {
      sessionStorage.setItem(key, value)
    },
    [`twake-chat.matrix.session:${homeserverUrl}`, JSON.stringify(credentials)]
  )
  await page.goto(new URL(`/rooms/${encodeURIComponent(roomId)}`, baseUrl).href)
  await page.getByTestId('start-call').click({ timeout: 60_000 })
  await page.getByTestId('call-camera-switch').check()
  await page.getByTestId('join-call').click()
  await page.getByTestId('call-stage').waitFor({ timeout: 60_000 })
  console.log('JOINED')
} catch (error) {
  const text = await page
    .locator('body')
    .innerText()
    .catch(() => '')
  const state = await page
    .evaluate(() => ({
      homeserver: window.HOMESERVER_URL,
      ran: Math.round(performance.now()),
      session: Object.keys(sessionStorage),
      local: Object.keys(localStorage)
    }))
    .catch(e => String(e))
  // One line: the test reads Bob line by line
  const report = `FAILED at ${page.url()}: ${text.slice(0, 300)} ${String(error)} STATE ${JSON.stringify(state)}`
  console.log(report.replace(/\s*\n\s*/g, ' | '))
  await browser.close()
  process.exit(1)
}

const stop = async () => {
  await browser.close()
  process.exit(0)
}
process.on('SIGTERM', () => void stop())
for (;;) {
  console.log(`TILES ${String(await page.getByTestId('call-tile').count())}`)
  await new Promise(resolve => setTimeout(resolve, 1000))
}
