import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { bobMentionsAlice, bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'
const APP_ID = 'app.twake.web.chat'

interface Pusher {
  app_id: string
  pushkey: string
  data: {
    format?: string
    endpoint?: string
    events_only?: boolean
    default_payload?: { show_text?: boolean; encrypted_body?: string }
  }
}

async function aliceToken(): Promise<string> {
  const response = await fetch(`${HOMESERVER}/_matrix/client/v3/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user: 'alice' },
      password: 'password'
    })
  })
  return ((await response.json()) as { access_token: string }).access_token
}

/** The web push pushers of alice, all her devices. */
async function webPushers(token: string): Promise<Pusher[]> {
  const response = await fetch(`${HOMESERVER}/_matrix/client/v3/pushers`, {
    headers: { authorization: `Bearer ${token}` }
  })
  const { pushers } = (await response.json()) as { pushers: Pusher[] }
  return pushers.filter(pusher => pusher.app_id === APP_ID)
}

test('browser notifications are on by default: « Turn on » of the arrival dialog asks the permission and sets push up for the tab closed', async ({
  app,
  browser,
  screen
}) => {
  const token = await aliceToken()
  try {
    // No push service in the test browser: a fake subscription, and a
    // permission that waits for the question, as on a first visit
    await browser.addInitScript(() => {
      const key = (text: string): ArrayBuffer =>
        new TextEncoder().encode(text).buffer
      let subscribed = false
      let permission: NotificationPermission = 'default'
      const subscription = {
        endpoint: 'https://push.example.test/e2e-subscription',
        getKey: (name: string) =>
          key(name === 'p256dh' ? 'e2e-p256dh-key' : 'e2e-auth-key'),
        unsubscribe: () => {
          subscribed = false
          return Promise.resolve(true)
        }
      }
      Object.defineProperties(PushManager.prototype, {
        getSubscription: {
          value: () => Promise.resolve(subscribed ? subscription : null)
        },
        subscribe: {
          value: () => {
            subscribed = true
            return Promise.resolve(subscription)
          }
        }
      })
      Object.defineProperty(Notification, 'permission', {
        get: () => permission
      })
      Notification.requestPermission = () => {
        permission = 'granted'
        sessionStorage.setItem('e2e-permission-asked', 'yes')
        return Promise.resolve(permission)
      }
    })
    await signIn({ app, browser, screen }, 'alice', {
      isNotificationPrompt: true
    })
    await expect(screen.getByTestId('notification-prompt')).toBeVisible({
      timeout: 30_000
    })
    // Nothing asked before the user chooses, a click elsewhere included
    expect(
      await browser.evaluate(() =>
        sessionStorage.getItem('e2e-permission-asked')
      )
    ).toBeNull()
    expect(await webPushers(token)).toHaveLength(0)

    // The browser asks on that click, not at load
    await screen.getByTestId('notification-prompt-enable').click()
    await expect
      .poll(
        () =>
          browser.evaluate(() =>
            sessionStorage.getItem('e2e-permission-asked')
          ),
        { timeout: 15_000 }
      )
      .toBe('yes')

    // The homeserver now calls the gateway for this device
    await expect
      .poll(async () => (await webPushers(token)).length, { timeout: 30_000 })
      .toBeGreaterThan(0)
    const [pusher] = await webPushers(token)
    expect(pusher?.data.format).toBe('full')
    expect(pusher?.data.endpoint).toBe(
      'https://push.example.test/e2e-subscription'
    )
    expect(pusher?.data.events_only).toBe(true)
    // The worker shows the text of a message in the clear, as the tab does,
    // and « You have an encrypted message » for an encrypted one
    expect(pusher?.data.default_payload?.show_text).toBe(true)
    expect(pusher?.data.default_payload?.encrypted_body).toBe(
      'You have an encrypted message'
    )

    await expect(screen.getByTestId('notification-prompt')).toBeHidden()
    await screen.getByTestId('open-settings').click()
    await screen.getByTestId('open-notifications').click()
    await expect(screen.getByTestId('browser-notifications')).toBeChecked()
    await expect(screen.getByTestId('closed-tab-notifications')).toContainText(
      'also arrive when Twake Chat is closed',
      { timeout: 30_000 }
    )

    // Off: the pusher goes
    await screen.getByTestId('browser-notifications').click()
    await expect
      .poll(async () => (await webPushers(token)).length, { timeout: 30_000 })
      .toBe(0)
  } finally {
    // Whatever happened, later tests find no pusher of this one
    for (const pusher of await webPushers(token)) {
      await fetch(`${HOMESERVER}/_matrix/client/v3/pushers/set`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          kind: null,
          app_id: pusher.app_id,
          pushkey: pusher.pushkey
        })
      })
    }
  }
})

test('the arrival dialog offers to get notified, and « Later » hides it for the next visits', async ({
  app,
  browser,
  screen
}) => {
  await browser.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', {
      get: () => 'default'
    })
    Notification.requestPermission = () => {
      sessionStorage.setItem('e2e-permission-asked', 'yes')
      return Promise.resolve('default')
    }
  })
  await signIn({ app, browser, screen }, 'alice', {
    isNotificationPrompt: true
  })
  await expect(screen.getByTestId('notification-prompt')).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('notification-prompt-later').click()
  await expect(screen.getByTestId('notification-prompt')).toBeHidden()
  expect(
    await browser.evaluate(() => sessionStorage.getItem('e2e-permission-asked'))
  ).toBeNull()

  // Snoozed on this device: a new visit does not show it
  await browser.reload()
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('notification-prompt')).toBeHidden()
})

test('a message elsewhere is notified with its author and room, opens it on a click, and « Mentions only » keeps quiet', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const here = `Here ${stamp}`
  const elsewhere = `Elsewhere ${stamp}`
  const hereId = await createRoom(here, 'Hello')
  const elsewhereId = await createRoom(elsewhere, 'Hello')
  // No push worker, so `new Notification` is used: a recorder in its place
  await browser.addInitScript(() => {
    const shown: { title: string; body?: string; onclick?: () => void }[] = []
    Object.assign(window, { e2eShown: shown })
    class Recorded {
      static readonly permission = 'granted'
      static requestPermission = (): Promise<string> =>
        Promise.resolve('granted')
      onclick?: () => void
      constructor(
        readonly title: string,
        options: NotificationOptions = {}
      ) {
        shown.push(Object.assign(this, { body: options.body }))
      }
      close(): void {
        // Nothing to close
      }
    }
    Object.defineProperty(window, 'Notification', { value: Recorded })
    ServiceWorkerContainer.prototype.getRegistration = () =>
      Promise.resolve(undefined)
  })
  type Shown = { title: string; body?: string; onclick?: () => void }
  const shownWith = (text: string): Promise<string[]> =>
    browser.evaluate(
      t =>
        (window as unknown as { e2eShown: Shown[] }).e2eShown
          .filter(n => (n.body ?? '').includes(t))
          .map(n => n.title),
      text
    )
  await signIn({ app, browser, screen })
  await openRoom({ screen }, here)

  await bobSays(elsewhereId, `news ${stamp}`)
  await expect
    .poll(() => shownWith(`news ${stamp}`), { timeout: 30_000 })
    .toEqual([`bob · ${elsewhere}`])

  // The room on screen is not notified
  await bobSays(hereId, `on screen ${stamp}`)
  await expect(
    screen.getByTestId('message').filter({ hasText: `on screen ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  expect(await shownWith(`on screen ${stamp}`)).toEqual([])

  // The click opens the room of the notification
  await browser.evaluate(t => {
    const shown = (window as unknown as { e2eShown: Shown[] }).e2eShown
    shown.find(n => (n.body ?? '').includes(t))?.onclick?.()
  }, `news ${stamp}`)
  await expect(screen.getByTestId('timeline').first()).toContainText(
    `news ${stamp}`,
    { timeout: 30_000 }
  )

  // « Mentions only »: a plain message arrives without a notification, a
  // mention with one
  await showRoomInfo({ screen })
  await screen.getByTestId('info-more').click()
  await screen.getByTestId('level-mentions').click()
  await openRoom({ screen }, here)
  await bobSays(elsewhereId, `chatter ${stamp}`)
  const row = screen.getByTestId('room-row').filter({ hasText: elsewhere })
  await expect(row.getByTestId('room-preview')).toContainText(
    `chatter ${stamp}`,
    { timeout: 30_000 }
  )
  await bobMentionsAlice(elsewhereId, `alice, look ${stamp}`)
  await expect
    .poll(() => shownWith(`alice, look ${stamp}`), { timeout: 30_000 })
    .toHaveLength(1)
  expect(await shownWith(`chatter ${stamp}`)).toEqual([])
})
