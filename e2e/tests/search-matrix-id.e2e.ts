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
