// An e-mail address of a received message is a link: a click writes to it in
// the mail composer, a right click offers « Compose an e-mail » and « Open in
// Mail » (Clément, 2026-11-25). A Matrix id stays a link to the person.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('an e-mail address in a message is a link with a compose and open in Mail menu', async ({
  app,
  browser,
  screen
}) => {
  const name = `Email ${String(Date.now())}`
  await createRoom(
    name,
    'Write to bob.smith@linagora.com. Or ping @bob:localhost'
  )
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const link = screen.getByRole('link', { name: 'bob.smith@linagora.com' })
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('data-testid', 'message-email')
  // The Matrix id is no e-mail, and the domain of the e-mail no web link
  await expect(screen.getByTestId('message-email')).toHaveCount(1)
  await expect(screen.getByRole('link', { name: 'linagora.com' })).toHaveCount(
    0
  )

  await browser.evaluate(() => {
    document
      .querySelector('[data-testid="message-email"]')
      ?.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      )
  })
  await expect(
    screen.getByRole('menuitem', { name: 'Compose an e-mail' })
  ).toBeVisible()
  const openInMail = screen.getByRole('menuitem', { name: 'Open in Mail' })
  await expect(openInMail).toBeVisible()
  await expect(openInMail).toHaveAttribute('target', '_blank')
  await expect(openInMail).toHaveAttribute('href', /mailto/)
  // The open menu is checked too
  await expectNoAxeViolations(browser)
})
