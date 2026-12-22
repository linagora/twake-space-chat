import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user with nobody to talk to sees the panda card on Create, and finds someone by their full Matrix id', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen }, 'erin')
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 60_000
  })

  await app.open('/new')

  const card = screen.getByTestId('create-no-contacts')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card).toContainText('No contacts yet')
  await expect(card).toContainText('@name:server')
  await expect(screen.getByTestId('create-group')).toBeVisible()

  await screen.getByTestId('create-search').fill('@bob:localhost')
  await expect(screen.getByTestId('create-contact')).toBeVisible({
    timeout: 15_000
  })
  await expect(screen.getByTestId('create-no-contacts')).toHaveCount(0)
})
