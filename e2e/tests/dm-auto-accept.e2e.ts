// A direct room someone invites the user to is joined at once: it shows as a
// conversation with an unread message, not as an invitation (D186).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { strangerDirectInvitesAlice } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a direct message from a new person shows as an unread conversation, not an invitation', async fixtures => {
  const { screen } = fixtures
  const text = `Hi ${String(Date.now())}`
  const { username } = await strangerDirectInvitesAlice(text)
  await signIn(fixtures)

  const row = screen.getByTestId('room-row').filter({ hasText: username })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await expect(row.getByTestId('unread-badge')).toHaveText('1', {
    timeout: 30_000
  })
  await expect(
    screen.getByTestId('invite').filter({ hasText: username })
  ).toHaveCount(0)
})
