// Several tabs of one browser share one Matrix client, in a shared worker
// (DECISION.md D19): a second tab opens signed in, without the SSO and
// without « another tab uses Twake Chat », and both stay live.
import { afterEach, test } from '@e2e-dev/web'
import { credentials, expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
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

test('a second tab opens signed in, and both tabs stay live', async fixtures => {
  const { browser, screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // The second tab: same origin, so this page reads what it shows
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

  // A room made now shows in both: the one client serves both tabs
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

  // The first tab goes on once the second closes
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

// The tabs of another build run another worker (its file is hashed): the
// keys store it holds is taken without asking (D124)
test('a new build takes the keys store from the old one, without asking', async fixtures => {
  const { app, browser, screen } = fixtures
  await app.open('/')
  // A tab left open holds the lock of the keys store, as the worker of the
  // build before the deployment does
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

  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('other-tab')).toHaveCount(0)
})

/** What the browser keeps of the session: sealed, never the token in clear. */
const readSealedSession = (
  browser: Parameters<Parameters<typeof test>[1]>[0]['browser']
) =>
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
                // The key of the crypto store is wrapped beside the session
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

test('the session outlives the tab, sealed, and goes at sign-out', async fixtures => {
  const { browser, screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(() => readSealedSession(browser), { timeout: 10_000 })
    .toEqual({ sessions: 1, clear: false, storeKeys: 1 })

  // What a closed tab loses: its session storage. The page opens signed in
  await browser.evaluate(() => {
    sessionStorage.clear()
    window.location.reload()
  })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('sign-in')).toHaveCount(0)

  // Signing out removes it: the next page asks to sign in
  await screen.getByTestId('app-bar-account').click()
  await screen.getByTestId('account-sign-out').click()
  await expect(screen.getByTestId('sign-in')).toBeVisible({ timeout: 30_000 })
  expect(await readSealedSession(browser)).toEqual({
    sessions: 0,
    clear: false,
    storeKeys: 0
  })
})

test('a keys store the server does not know is abandoned: a new device signs in', async fixtures => {
  const { browser, screen } = fixtures
  // The client runs in the page: a shared worker outlives the reload and
  // keeps the store open, which the deletion below would wait for
  await browser.addInitScript(
    'Object.defineProperty(window, "SharedWorker", { value: undefined })'
  )
  // Once the device published its keys (the room list shows from its cache
  // before): what the server knows for it from then on
  await fixtures.app.open('/')
  const published = browser.waitForResponse(/\/keys\/upload$/, {
    timeout: 60_000
  })
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await published
  // One device id per account (D368)
  const deviceKey = 'twake-chat.matrix.device-id:@alice:localhost'
  const readDeviceId = (): Promise<string | null> =>
    browser.evaluate((key: string) => localStorage.getItem(key), deviceKey)
  const before = await readDeviceId()
  expect(before).toBeTruthy()

  // The keys store goes (a profile the browser cleaned), the device id stays
  // (D72): the server knows other keys for it than the fresh store makes.
  // Deleted from a page of the origin without the client, which holds it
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

  // Abandoned: signed out, and the SSO signs a new device in
  await browser.goto('/')
  const account = credentials.user('alice')
  await screen.getByLabel('Email Address').fill(account.username)
  await screen.getByLabel('Password').fill(account.password)
  await screen.getByRole('button', { name: 'Login' }).click()
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 60_000 })
  await expect.poll(readDeviceId, { timeout: 30_000 }).not.toBe(before)
})
