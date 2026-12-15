import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('Ctrl+K offers to join a room of another server named by its address', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  await browser.keyboard.press('Control+k')
  await screen.getByTestId('switcher-input').fill('#lobby:other.example')
  // A Join row, nothing joined yet: Enter only opens the preview (D581)
  await expect(screen.getByTestId('switcher-option').first()).toContainText(
    'Join',
    { timeout: 10_000 }
  )
  await browser.keyboard.press('Enter')

  await expect(browser).toHaveURL(
    /\/rooms\/%23lobby%3Aother\.example\?via=other\.example/,
    { timeout: 10_000 }
  )
})

test('Ctrl+K offers no Join for plain words', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await browser.keyboard.press('Control+k')
  await screen.getByTestId('switcher-input').fill('lobby other example')
  await expect(screen.getByText('Join', { exact: true })).toHaveCount(0)
})
