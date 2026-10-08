// Moderating the members of a room as the Flutter Twake Chat: ban with a
// reason and unban, read-only members.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('an owner bans a member with a reason, then lifts the ban', async fixtures => {
  const { screen } = fixtures
  const name = `Ban ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)

  const panel = screen.getByTestId('info-panel')
  const bob = panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  await bob.getByTestId('member-menu').click()
  await screen.getByTestId('member-ban').click()
  await screen.getByTestId('reason').fill('Off topic')
  await screen.getByTestId('confirm').click()

  const banned = panel
    .getByTestId('banned-member')
    .filter({ hasText: '@bob:localhost' })
  await expect(banned).toBeVisible({ timeout: 30_000 })
  await expect(bob).toHaveCount(0)

  await banned.getByRole('button', { name: /^Unban/ }).click()
  await expect(banned).toHaveCount(0, { timeout: 30_000 })
})

test('an owner makes a member read-only, then lets them post again', async fixtures => {
  const { screen } = fixtures
  const name = `Read only ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)

  const panel = screen.getByTestId('info-panel')
  const bob = panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  await bob.getByTestId('member-menu').click()
  await screen.getByTestId('member-read-only').click()
  await expect(bob).toContainText('Read-only', { timeout: 30_000 })

  await bob.getByTestId('member-menu').click()
  await expect(screen.getByTestId('member-read-only')).toHaveText(
    'Allow to post'
  )
  await screen.getByTestId('member-read-only').click()
  await expect(bob).not.toContainText('Read-only', { timeout: 30_000 })
})
