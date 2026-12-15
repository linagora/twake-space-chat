// #1244, D695: a Matrix id typed in full in the search of the room list offers
// that person, whether or not the directory knows her, and opens the direct
// conversation. Written for the nightly run.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a Matrix id typed in full in the search offers that person and opens the conversation', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // Surrounding spaces are ignored
  await screen.getByTestId('room-list-search').fill('  @bob:localhost ')
  const bob = screen.getByTestId('contact-row').filter({ hasText: '@bob:' })
  await expect(bob.first()).toBeVisible({ timeout: 30_000 })
  await expect(bob.first()).toContainText('@bob:localhost')

  await bob.first().click()
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('room-list-search')).toHaveValue('')
})
