// A room someone of the own server invites the user to, direct or not, is
// joined at once: it shows as a conversation, not as an invitation (D186,
// D248). An invitation from another server waits for an answer (D556): the
// stack has one server, so src/ui/InvitesSection.spec.tsx covers that side.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { bobInvitesAlice, strangerDirectInvitesAlice } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a direct message from a new person shows as an unread conversation, not an invitation', async ({
  app,
  browser,
  screen
}) => {
  const text = `Hi ${String(Date.now())}`
  const { username } = await strangerDirectInvitesAlice(text)
  await signIn({ app, browser, screen })

  const row = screen.getByTestId('room-row').filter({ hasText: username })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await expect(row.getByTestId('unread-badge')).toHaveText('1', {
    timeout: 30_000
  })
  await expect(
    screen.getByTestId('invite').filter({ hasText: username })
  ).toHaveCount(0)
})

test('a group the user is invited to is joined at once, with no Join or Decline', async ({
  app,
  browser,
  screen
}) => {
  const name = `Group ${String(Date.now())}`
  await bobInvitesAlice(name)
  await signIn({ app, browser, screen })

  await expect(
    screen.getByTestId('room-row').filter({ hasText: name })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('invite')).toHaveCount(0)
  await expect(screen.getByTestId('invite-accept')).toHaveCount(0)
})
