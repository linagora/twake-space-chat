import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('classic emoticons typed in the composer turn into emojis in the sent message', async ({
  app,
  browser,
  screen
}) => {
  const name = `Emoticons ${String(Date.now())}`
  await createRoom(name, 'hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await input.pressSequentially('ok :D :P')
  await expect(input).toHaveText('ok 😄 :P')
  await input.press('Enter')

  await expect(
    screen.getByTestId('message').filter({ hasText: 'ok 😄 😛' })
  ).toBeVisible({ timeout: 30_000 })
})

test('« :v » is sent as text and drawn as a Pac-Man image in the bubble', async ({
  app,
  browser,
  screen
}) => {
  const name = `Pacman ${String(Date.now())}`
  await createRoom(name, 'hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await input.pressSequentially('gg :v')
  await expect(input).toHaveText('gg :v')
  await input.press('Enter')

  const bubble = screen.getByTestId('message').filter({ hasText: 'gg' })
  await expect(bubble.getByRole('img', { name: ':v' })).toBeVisible({
    timeout: 30_000
  })
})
