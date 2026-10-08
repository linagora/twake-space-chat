// Who sees the e-mail and phone of the user (DECISION.md D78): the choice in
// the profile of the Settings reaches ToM, and is read back on the next visit.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { aliceReadsVisibility } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user chooses who sees their e-mail and phone', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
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
