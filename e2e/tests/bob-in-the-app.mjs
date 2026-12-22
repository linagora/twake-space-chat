import { createInterface } from 'node:readline'

import { chromium } from 'playwright-core'

const [baseUrl, roomId, user = 'bob'] = process.argv.slice(2)
const browser = await chromium.launch()
const page = await (await browser.newContext()).newPage()

try {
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
  await page.goto(new URL('/embed/overlay.html', baseUrl).href)
  await page.evaluate(async session => {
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
  await page
    .getByTestId('device-unlocked')
    .waitFor({ state: 'attached', timeout: 90_000 })
  console.log(`OPEN ${login.device_id}`)
} catch (error) {
  const text = await page
    .locator('body')
    .innerText()
    .catch(() => '')
  const report = `FAILED at ${page.url()}: ${text.slice(0, 300)} ${String(error)}`
  console.log(report.replace(/\s*\n\s*/g, ' | '))
  await browser.close()
  process.exit(1)
}

createInterface({ input: process.stdin }).on('line', line => {
  if (!line.startsWith('SAY ')) return
  void (async () => {
    await page.getByTestId('composer-input').fill(line.slice('SAY '.length))
    await page.getByTestId('composer-send').click()
  })()
})

const stop = async () => {
  await browser.close()
  process.exit(0)
}
process.on('SIGTERM', () => void stop())
const told = new Set()
for (;;) {
  const seen = await page.evaluate(() => ({
    texts: [...document.querySelectorAll('[data-testid="message"]')].map(
      message => message.textContent ?? ''
    ),
    undecryptable: document.querySelectorAll('[data-testid="undecryptable"]')
      .length
  }))
  for (const text of seen.texts) {
    if (told.has(text)) continue
    told.add(text)
    console.log(`READ ${JSON.stringify(text)}`)
  }
  console.log(`UNDECRYPTABLE ${String(seen.undecryptable)}`)
  await new Promise(resolve => setTimeout(resolve, 1000))
}
