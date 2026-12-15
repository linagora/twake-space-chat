import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// Bug of 2026-11-22: after one Escape the composer offered no list at all
// until the page was reloaded
test('Escape closes the list of the word being typed only: a new « @ » or « : » offers it again', async ({
  app,
  browser,
  screen
}) => {
  const name = `Escape list ${String(Date.now())}`
  await createRoom(name, 'hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  await input.click()

  await input.pressSequentially('@')
  await expect(screen.getByTestId('mention-suggestions')).toBeVisible()
  await input.press('Escape')
  await expect(screen.getByTestId('mention-suggestions')).toHaveCount(0)
  // Closed for that word while it is typed on
  await input.pressSequentially('a')
  await expect(screen.getByTestId('mention-suggestions')).toHaveCount(0)

  // The field emptied, the same trigger offers its list again
  await input.fill('')
  await input.pressSequentially('@')
  await expect(screen.getByTestId('mention-suggestions')).toBeVisible()
  await input.press('Escape')
  await expect(screen.getByTestId('mention-suggestions')).toHaveCount(0)

  // Another trigger too
  await input.fill('')
  await input.pressSequentially(':smi')
  await expect(screen.getByTestId('emoji-suggestions')).toBeVisible()
  await input.press('Escape')
  await expect(screen.getByTestId('emoji-suggestions')).toHaveCount(0)
})
