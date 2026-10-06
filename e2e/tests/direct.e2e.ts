import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user picks a person, sees what they typed in bold, and starts the conversation on « Create »', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('create-room').click()
  await screen.getByRole('tab', { name: 'Direct message' }).click()
  await expect(screen.getByTestId('create-submit')).toBeDisabled()
  const field = screen.getByTestId('create-person')
  await field.fill('bo')
  const bob = screen.getByTestId('person-option').filter({ hasText: 'bob' })
  await expect(bob.first()).toBeVisible({ timeout: 30_000 })
  // The letters typed show in bold in each result
  await expect(bob.first().getByTestId('highlight').first()).toHaveText(/^bo$/i)
  await field.press('ArrowDown')
  await field.press('Enter')

  // Picking is not creating: the dialog waits for « Create »
  await expect(field).toHaveValue(/bob/i)
  await expect(screen.getByTestId('create-submit')).toBeEnabled()
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByTestId('create-person')).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
})
