import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { aliceReadsVisibility } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user chooses who sees their e-mail and phone', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click()
  await expect(screen.getByTestId('contacts-visibility')).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('visibility-private').click()
  await expect(screen.getByTestId('visibility-private')).toBeChecked()
  await expect.poll(aliceReadsVisibility, { timeout: 15_000 }).toBe('private')

  await screen.getByTestId('visibility-contacts').click()
  await expect(screen.getByTestId('visibility-contacts')).toBeChecked()
  await expect(screen.getByTestId('visibility-private')).not.toBeChecked()
  await expect.poll(aliceReadsVisibility, { timeout: 15_000 }).toBe('contacts')
})

test('changing who sees the e-mail and phone keeps the three choices on screen', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click()
  await expect(screen.getByTestId('contacts-visibility')).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('visibility-public').click()
  await expect(screen.getByTestId('visibility-public')).toBeChecked()
  await expect(screen.getByTestId('visibility-private')).toBeVisible()
  await expect(screen.getByTestId('visibility-contacts')).toBeVisible()
  await expect.poll(aliceReadsVisibility, { timeout: 15_000 }).toBe('public')
  await expect(screen.getByTestId('contacts-visibility')).toBeVisible()
  await expect(screen.getByTestId('visibility-private')).toBeVisible()
  await expect(screen.getByTestId('visibility-contacts')).toBeVisible()
  await expect(screen.getByTestId('visibility-public')).toBeChecked()

  await screen.getByTestId('visibility-contacts').click()
  await expect.poll(aliceReadsVisibility, { timeout: 15_000 }).toBe('contacts')
})
