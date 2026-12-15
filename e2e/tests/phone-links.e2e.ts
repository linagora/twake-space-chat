// A phone number of a received message is a tel: link, with a menu to copy it.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a phone number in a message is a tel: link with a call and copy menu', async ({
  app,
  browser,
  screen
}) => {
  const name = `Phone ${String(Date.now())}`
  await createRoom(name, 'Call me on +33 1 23 45 67 89, not on 2026-10-08')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const link = screen.getByRole('link', { name: '+33 1 23 45 67 89' })
  await expect(link).toHaveAttribute('href', 'tel:+33123456789')
  await expect(screen.getByRole('link', { name: /2026/ })).toHaveCount(0)

  await browser.evaluate(() => {
    document
      .querySelector('a[href^="tel:"]')
      ?.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      )
  })
  await expect(
    screen.getByRole('menuitem', { name: 'Call +33 1 23 45 67 89' })
  ).toBeVisible()
  await expect(
    screen.getByRole('menuitem', { name: 'Copy the number' })
  ).toBeVisible()
  // The open menu is checked too
  await expectNoAxeViolations(browser)
})
