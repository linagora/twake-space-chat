// While the first sync is read (rooms and their receipts), the room list is a
// skeleton shimmer: no row, no counter, then the real list at once (DECISION.md D518).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the room list is a skeleton until the first sync is read, then the rows', async ({
  app,
  browser,
  screen
}) => {
  // The first answers of the sliding sync come late
  await browser.route('**/org.matrix.simplified_msc3575/sync*', async route => {
    await new Promise(resolve => setTimeout(resolve, 4000))
    await route.continue()
  })

  const signedIn = signIn({ app, browser, screen })

  await expect(screen.getByTestId('room-list-skeleton')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('room-row')).toHaveCount(0)

  await signedIn
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('room-list-skeleton')).toHaveCount(0)
})
