import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the room list is a skeleton until the first sync is read, then the rows', async ({
  app,
  browser,
  screen
}) => {
  await browser.route('**/org.matrix.simplified_msc3575/sync*', async route => {
    await new Promise(resolve => setTimeout(resolve, 4000))
    await route.continue()
  })

  const signedIn = signIn({ app, browser, screen })

  await expect(screen.getByTestId('room-list-skeleton')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('room-row')).toHaveCount(0)

  await signedIn
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('room-list-skeleton')).toHaveCount(0)
})

test('a reload shows the rooms of the last screen while the session starts, and a pressed one opens', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Last screen ${stamp}`
  await createRoom(name, `Root ${stamp}`)
  // The page then checks its session itself, on a request the test can hold.
  await browser.addInitScript(() => {
    Reflect.deleteProperty(window, 'SharedWorker')
  })
  await signIn({ app, browser, screen })
  await expect(
    screen.getByTestId('room-row').filter({ hasText: name })
  ).toBeVisible({ timeout: 60_000 })
  await expect
    .poll(
      () =>
        browser.evaluate(
          ([room]) =>
            Object.entries(localStorage).some(
              ([key, value]) =>
                key.startsWith('twake-chat.rooms:') &&
                String(value).includes(room ?? '')
            ),
          [name]
        ),
      { timeout: 30_000 }
    )
    .toBe(true)

  let release = (): void => undefined
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  await browser.route('**/_matrix/client/v3/account/whoami', async route => {
    await held
    await route.continue()
  })
  await browser.reload()

  const last = screen.getByTestId('last-room-row').filter({ hasText: name })
  await expect(last).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('unread-badge')).toHaveCount(0)
  await expect(screen.getByTestId('room-row')).toHaveCount(0)
  await expectNoAxeViolations(browser)
  await last.click()
  await expect(last).toHaveAttribute('aria-current', 'page')

  release()
  await expect(
    screen.getByTestId('message').filter({ hasText: `Root ${stamp}` })
  ).toBeVisible({ timeout: 60_000 })
  await expect(screen.getByTestId('last-room-row')).toHaveCount(0)
})
