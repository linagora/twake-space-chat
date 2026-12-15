// #1363: the people search of the room list asks the directory of ToM once
// the typing rests: a word typed key by key is one POST lookup/match, not
// one per key (each is taken from the rate limit of the user at ToM, 100 a
// minute). Written for the nightly run (D616).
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
    // The preflight of CORS is no lookup
    if (route.request.method === 'POST') {
      lookups.push(route.request.postData ?? '')
    }
    await route.fallback()
  })

  await screen.getByTestId('room-list-search').click()
  await screen.getByTestId('room-list-search').pressSequentially('bob')

  const bob = screen.getByTestId('contact-row').filter({ hasText: '@bob:' })
  await expect(bob.first()).toBeVisible({ timeout: 30_000 })
  // Nothing more goes out once the typing rested
  await new Promise(resolve => setTimeout(resolve, 2_000))
  expect(lookups).toHaveLength(1)
  expect(lookups[0]).toContain('"bob"')
})
