// Issue #1448: in an encrypted room, a message that arrived in the clear
// showed like any other. Its bubble now says « Not encrypted »; a message
// the app sent, encrypted, says nothing. The proof of concept of the issue:
// a member puts a clear `m.room.message` through the client API.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a message sent in the clear in an encrypted room says it is not encrypted', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Shield ${stamp}`
  const clear = `sent in the clear ${stamp}`
  const sealed = `sent encrypted ${stamp}`
  // Bob writes through the API, which encrypts nothing
  await createRoom(name, clear, [], { encrypted: true })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const forged = screen.getByTestId('message').filter({ hasText: clear })
  await expect(forged).toBeVisible({ timeout: 30_000 })
  await expect(forged.getByTestId('message-shield-mark')).toHaveText(
    'Not encrypted',
    { timeout: 30_000 }
  )
  // Said to a screen reader too
  await expect(
    screen.getByRole('article', { name: /Not encrypted/ })
  ).toHaveCount(1)

  await screen.getByTestId('composer-input').fill(sealed)
  await screen.getByTestId('composer-send').click()
  const own = screen.getByTestId('message').filter({ hasText: sealed })
  await expect(own.getByTestId('message-sending')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(own.getByTestId('message-shield-mark')).toHaveCount(0)
})
