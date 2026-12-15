import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, startCall } from './flows'
import { createRoom } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// Menus, dialogs and the call view are built at their first use (D5xx): the
// first room opened must still give all of them
test('the first room opened gives its message menu, and a call its view', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const text = `First open ${stamp}`
  await createRoom(`First open ${stamp}`, text)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `First open ${stamp}`)

  const message = screen.getByTestId('message').filter({ hasText: text })
  await expect(screen.getByTestId('call-stage')).toHaveCount(0)
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await expect(screen.getByRole('menuitem').first()).toBeVisible()
  await browser.keyboard.press('Escape')
  await expect(screen.getByRole('menuitem')).toHaveCount(0)

  await startCall({ screen })
  await screen.getByTestId('join-call').click()
  await expect(screen.getByTestId('call-stage')).toBeVisible({
    timeout: 30_000
  })
})
