import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a message left « Not sent » is back in the composer after a reload (#685)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Unsent ${String(Date.now())}`
  await createRoom(name, 'hello')
  // The client runs in the page: the route below stands for a dropped network
  await browser.addInitScript(
    'Object.defineProperty(window, "SharedWorker", { value: undefined })'
  )
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await browser.route(/\/rooms\/[^/]+\/send\/m\.room\.message\//, route =>
    route.abort()
  )
  const text = `left unsent ${String(Date.now())}`
  await screen.getByTestId('composer-input').fill(text)
  await browser.keyboard.press('Enter')
  await expect(
    screen.getByTestId('message').filter({ hasText: text })
  ).toContainText('Not sent', { timeout: 30_000 })

  await browser.unroute(/\/rooms\/[^/]+\/send\/m\.room\.message\//)
  await browser.reload()
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('composer-input')).toHaveValue(text, {
    timeout: 30_000
  })
  // Never sent behind the user's back
  await expect(
    screen.getByTestId('message').filter({ hasText: text })
  ).toHaveCount(0)
})
