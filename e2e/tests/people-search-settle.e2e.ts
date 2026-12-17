import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const LOOKUP = '**/_twake/identity/v1/lookup/match'

test('typing a word in the search of the room list sends a single lookup to ToM', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  const lookups: string[] = []
  await browser.route(LOOKUP, async route => {
    if (route.request.method === 'POST') {
      lookups.push(route.request.postData ?? '')
    }
    await route.fallback()
  })

  await screen.getByTestId('room-list-search').click()
  await screen.getByTestId('room-list-search').pressSequentially('bob')

  const bob = screen.getByTestId('contact-row').filter({ hasText: '@bob:' })
  await expect(bob.first()).toBeVisible({ timeout: 30_000 })
  await new Promise(resolve => setTimeout(resolve, 2_000))
  expect(lookups).toHaveLength(1)
  expect(lookups[0]).toContain('"bob"')
})
