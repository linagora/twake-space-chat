// Bob receiving the media of an encrypted room (encrypted-attachments.e2e.ts),
// in a process of his own: prints OPEN <device id>; once alice has sent a
// photo and a file, prints one line per step: LOG <console error or failed
// request>, STEP <name> <json>. Steps: preview, viewer, download-photo,
// download-file. Usage: node tests/bob-media.mjs <app url> <room id> <photo>
// <file> [user]
import { readFileSync } from 'node:fs'

import { chromium } from 'playwright-core'

const [baseUrl, roomId, photoPath, filePath, user = 'bob'] =
  process.argv.slice(2)
const browser = await chromium.launch()
const page = await (
  await browser.newContext({ acceptDownloads: true })
).newPage()
const log = text => console.log(`LOG ${text.replace(/\s*\n\s*/g, ' | ')}`)
page.on('console', message => {
  if (['error', 'warning'].includes(message.type()))
    log(`console.${message.type()}: ${message.text()}`)
})
page.on('pageerror', error => log(`pageerror: ${String(error)}`))
page.on('requestfailed', request =>
  log(
    `requestfailed ${request.method()} ${request.url()} ${request.failure()?.errorText}`
  )
)
page.on('response', response => {
  if (response.status() >= 400)
    log(
      `response ${String(response.status())} ${response.request().method()} ${response.url()}`
    )
})
const step = (name, value) =>
  console.log(`STEP ${name} ${JSON.stringify(value)}`)

try {
  // Bob's session, opened through the API and handed to the page as the app
  // keeps it (sealed in IndexedDB, D72): quicker than the SSO, which has its
  // own tests
  const homeserverUrl = 'http://127.0.0.1:8008'
  const login = await (
    await fetch(`${homeserverUrl}/_matrix/client/v3/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        type: 'm.login.password',
        identifier: { type: 'm.id.user', user },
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
  // A static page of the origin of the app, to write in its storage
  await page.goto(new URL('/embed/overlay.html', baseUrl).href)
  await page.evaluate(async session => {
    // As if the dialog of the first visit (D261) had been closed already
    localStorage.setItem('twake-chat.personalized', '1')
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
  }, credentials)
  await page.goto(new URL(`/rooms/${encodeURIComponent(roomId)}`, baseUrl).href)
  await page.getByTestId('timeline').waitFor({ timeout: 60_000 })
  // His keys go up once the device has unlocked itself: a message sent
  // before would not be shared with it
  await page
    .getByTestId('device-unlocked')
    .waitFor({ state: 'attached', timeout: 90_000 })
  console.log(`OPEN ${login.device_id}`)
  // Alice sends now: the photo, then the file
  const preview = page.getByTestId('image-preview').first()
  await preview.waitFor({ timeout: 90_000 })
  await page
    .waitForFunction(
      () => {
        const img = document.querySelector('[data-testid="image-preview"] img')
        return (
          img instanceof HTMLImageElement &&
          img.complete &&
          img.naturalWidth > 0
        )
      },
      undefined,
      { timeout: 30_000 }
    )
    .then(
      () => step('preview', { ok: true }),
      error =>
        step('preview', {
          ok: false,
          error: String(error).slice(0, 200),
          html: ''
        })
    )
  await preview.click()
  const viewer = page.getByTestId('image-viewer')
  await viewer.waitFor({ timeout: 15_000 })
  await page
    .waitForFunction(
      () => {
        const img = document.querySelector('[data-testid="image-viewer"] img')
        return (
          img instanceof HTMLImageElement &&
          img.complete &&
          img.naturalWidth > 0
        )
      },
      undefined,
      { timeout: 30_000 }
    )
    .then(
      () => step('viewer', { ok: true }),
      error => step('viewer', { ok: false, error: String(error).slice(0, 200) })
    )
  const photoDownload = page.waitForEvent('download', { timeout: 30_000 })
  await viewer.getByTestId('image-viewer-download').click()
  await photoDownload.then(
    async download => {
      const same = readFileSync(await download.path()).equals(
        readFileSync(photoPath)
      )
      step('download-photo', { ok: same, name: download.suggestedFilename() })
    },
    error =>
      step('download-photo', { ok: false, error: String(error).slice(0, 200) })
  )
  await viewer.getByRole('button', { name: 'Close' }).click()
  const chip = page
    .getByTestId('message')
    .getByRole('button', { name: /notes\.txt/ })
  await chip.waitFor({ timeout: 60_000 })
  const fileDownload = page.waitForEvent('download', { timeout: 30_000 })
  await chip.click()
  await fileDownload.then(
    async download => {
      const same = readFileSync(await download.path()).equals(
        readFileSync(filePath)
      )
      step('download-file', { ok: same, name: download.suggestedFilename() })
    },
    error =>
      step('download-file', { ok: false, error: String(error).slice(0, 200) })
  )
  step('undecryptable', {
    count: await page.locator('[data-testid="undecryptable"]').count()
  })
  console.log('DONE')
} catch (error) {
  const text = await page
    .locator('body')
    .innerText()
    .catch(() => '')
  console.log(
    `FAILED at ${page.url()}: ${text.slice(0, 300)} ${String(error)}`.replace(
      /\s*\n\s*/g,
      ' | '
    )
  )
  await browser.close()
  process.exit(1)
}
await browser.close()
process.exit(0)
