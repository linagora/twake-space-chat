import { afterEach, test } from '@e2e-dev/web'
import { credentials, expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn, type Fixtures } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

declare global {
  interface Window {
    secondTab?: Window | null
    HOMESERVER_URL?: string
  }
}

test('a second tab opens signed in, and both tabs stay live', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await browser.evaluate(() => {
    window.secondTab = window.open('/', '_blank')
  })
  const secondTabShows = (testId: string): Promise<boolean> =>
    browser.evaluate(
      id =>
        window.secondTab?.location.origin === window.location.origin &&
        window.secondTab.document.querySelector(`[data-testid="${id}"]`) !==
          null,
      testId
    )
  await expect
    .poll(() => secondTabShows('room-list'), { timeout: 30_000 })
    .toBe(true)
  expect(await secondTabShows('sign-in')).toBe(false)
  expect(await secondTabShows('other-tab')).toBe(false)

  const name = `Two tabs ${String(Date.now())}`
  await createRoom(name, `Seen twice ${name}`)
  await expect(
    screen.getByTestId('room-row').filter({ hasText: name })
  ).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(
      () =>
        browser.evaluate(
          roomName =>
            [
              ...(window.secondTab?.document.querySelectorAll(
                '[data-testid="room-row"]'
              ) ?? [])
            ].some(row => row.textContent.includes(roomName)),
          name
        ),
      { timeout: 30_000 }
    )
    .toBe(true)

  await browser.evaluate(() => {
    window.secondTab?.close()
  })
  const after = `After the second tab ${String(Date.now())}`
  await createRoom(after, `Still live ${after}`)
  await expect(
    screen.getByTestId('room-row').filter({ hasText: after })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('other-tab')).toHaveCount(0)
})

test('a new build takes the keys store from the old one, without asking', async ({
  app,
  browser,
  screen
}) => {
  await app.open('/')
  await browser.evaluate(() => {
    window.secondTab = window.open('/', '_blank')
  })
  await expect
    .poll(() =>
      browser.evaluate(
        () => window.secondTab?.document.readyState === 'complete'
      )
    )
    .toBe(true)
  await browser.evaluate(() => {
    void window.secondTab?.navigator.locks
      .request(
        `twake-chat:${window.HOMESERVER_URL ?? ''}`,
        () => new Promise(() => undefined)
      )
      .catch(() => undefined)
  })

  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('other-tab')).toHaveCount(0)
})

const readSealedSession = (browser: Fixtures['browser']) =>
  browser.evaluate(
    () =>
      new Promise<{ sessions: number; clear: boolean; storeKeys: number }>(
        (resolve, reject) => {
          const open = indexedDB.open('twake-chat-session')
          open.onerror = () => {
            reject(new Error('no session store'))
          }
          open.onsuccess = () => {
            const store = open.result
              .transaction('session')
              .objectStore('session')
            const keys = store.getAllKeys()
            const all = store.getAll()
            all.onsuccess = () => {
              const names = keys.result.map(String)
              const sealed = (all.result as { data?: ArrayBuffer }[]).filter(
                (value, index) =>
                  names[index]?.startsWith('session:') === true &&
                  value.data instanceof ArrayBuffer
              )
              resolve({
                storeKeys: names.filter(name => name.startsWith('store-key:'))
                  .length,
                sessions: sealed.length,
                clear: sealed.some(value =>
                  new TextDecoder().decode(value.data).includes('accessToken')
                )
              })
            }
          }
        }
      )
  )

test('the session outlives the tab, sealed, and goes at sign-out', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(() => readSealedSession(browser), { timeout: 10_000 })
    .toEqual({ sessions: 1, clear: false, storeKeys: 1 })

  await browser.evaluate(() => {
    sessionStorage.clear()
    window.location.reload()
  })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('sign-in')).toHaveCount(0)

  await screen.getByTestId('app-bar-account').click()
  await screen.getByTestId('account-sign-out').click()
  await expect(screen.getByTestId('sign-in')).toBeVisible({ timeout: 30_000 })
  expect(await readSealedSession(browser)).toEqual({
    sessions: 0,
    clear: false,
    storeKeys: 0
  })
})

test('a keys store the server does not know is abandoned: a new device signs in', async ({
  app,
  browser,
  screen
}) => {
  await browser.addInitScript(
    'Object.defineProperty(window, "SharedWorker", { value: undefined })'
  )
  await app.open('/')
  const published = browser.waitForResponse(/\/keys\/upload$/, {
    timeout: 60_000
  })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await published
  const deviceKey = 'twake-chat.matrix.device-id:@alice:localhost'
  const readDeviceId = (): Promise<string | null> =>
    browser.evaluate((key: string) => localStorage.getItem(key), deviceKey)
  const before = await readDeviceId()
  expect(before).toBeTruthy()

  await browser.goto('/embed/overlay.html')
  await browser.evaluate(
    (prefix: string) =>
      Promise.all(
        ['::matrix-sdk-crypto', '::matrix-sdk-crypto-meta'].map(
          suffix =>
            new Promise<boolean>(resolve => {
              const request = indexedDB.deleteDatabase(`${prefix}${suffix}`)
              request.onsuccess = () => {
                resolve(true)
              }
              request.onerror = () => {
                resolve(false)
              }
            })
        )
      ),
    `twake-chat:http://127.0.0.1:8008:@alice:localhost:${before ?? ''}`
  )

  await browser.goto('/')
  const account = credentials.user('alice')
  await screen.getByLabel('Email Address').fill(account.username)
  await screen.getByLabel('Password').fill(account.password)
  await screen.getByRole('button', { name: 'Login' }).click()
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 60_000 })
  await expect.poll(readDeviceId, { timeout: 30_000 }).not.toBe(before)
})
