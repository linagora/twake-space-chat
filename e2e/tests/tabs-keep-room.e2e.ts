// The Contacts, Chat and Activity tabs change the left pane only: the open
// room stays in the centre, with its address (DECISION.md D182).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('switching tabs keeps the open room in the centre', async ({
  app,
  browser,
  screen
}) => {
  const name = `Tabs ${Date.now()}`
  await createRoom(name, 'Hello tabs')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('nav-contacts').click()
  await expect(screen.getByTestId('contacts')).toBeVisible()
  await expect(screen.getByTestId('composer-input')).toBeVisible()

  // Activity is a tab of the bottom bar, left of Chat (D654)
  await screen.getByTestId('nav-chat').click()
  await screen.getByTestId('nav-activity').click()
  await expect(screen.getByTestId('activity')).toBeVisible()
  await expect(screen.getByTestId('composer-input')).toBeVisible()

  await expect(browser).toHaveURL(/\/rooms\/.+\/activity$/)
  await screen.getByTestId('nav-chat').click()
  await expect(screen.getByTestId('activity')).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toBeVisible()
})
