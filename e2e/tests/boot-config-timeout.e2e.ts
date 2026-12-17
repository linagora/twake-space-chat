import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { seeNoAutoSignIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const CONFIG = '**/config.json'

test('a /config.json that never answers shows Retry, and Retry reaches sign-in once it answers', async ({
  app,
  browser,
  screen
}) => {
  await seeNoAutoSignIn({ browser })
  let release = () => {}
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  await browser.route(CONFIG, async route => {
    await held
    await route.abort()
  })

  await app.open('/')

  const retry = screen.getByRole('button', { name: 'Retry' })
  await expect(retry).toBeVisible({ timeout: 30_000 })
  await expect(
    screen.getByText('The server did not answer', { exact: false })
  ).toBeVisible()
  await expectNoAxeViolations(browser)

  await browser.unroute(CONFIG)
  release()
  await retry.click()

  await expect(screen.getByTestId('sign-in')).toBeVisible({ timeout: 30_000 })
})
