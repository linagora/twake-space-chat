import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('an address in a message opens in a new tab, with or without scheme', async ({
  app,
  browser,
  screen
}) => {
  const name = `Message links ${String(Date.now())}`
  await createRoom(name, 'hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen.getByTestId('composer-input').click()
  await screen
    .getByTestId('composer-input')
    .pressSequentially(
      'see www.example.org and (https://example.org/a_(b)), thanks'
    )
  await screen.getByTestId('composer-send').click()

  const message = screen.getByTestId('message').filter({ hasText: 'thanks' })
  const www = message.getByRole('link', { name: 'www.example.org' })
  await expect(www).toHaveAttribute('href', 'https://www.example.org')
  await expect(www).toHaveAttribute('target', '_blank')
  await expect(www).toHaveAttribute('rel', /noopener/)
  await expect(
    message.getByRole('link', { name: 'https://example.org/a_(b)' })
  ).toHaveAttribute('href', 'https://example.org/a_(b)')
})
