// D-loading: the start of the app shows the animation of the Flutter loading
// screen until the room list is there.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the loading screen plays the animation before the room list', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open('/')
  await expect(screen.getByTestId('splash-animation')).toBeAttached()
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
})
