// A change carries its room (DECISION.md D537): a typing in another room
// leaves the open room as it was, and the next message of the open room still
// arrives (no view is left stale).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobSays, bobTypes, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a typing in another room leaves the open room responsive and intact', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const open = await createRoom(`Open ${stamp}`, 'First of the open room')
  const other = await createRoom(`Other ${stamp}`, 'First of the other room')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Open ${stamp}`)
  const first = screen
    .getByTestId('message')
    .filter({ hasText: 'First of the open room' })
  await expect(first).toBeVisible({ timeout: 30_000 })

  await bobTypes(other, 5_000)
  await bobTypes(other, 5_000)

  await expect(first).toBeVisible()
  // The open room still follows the sync
  await bobSays(open, 'Second of the open room')
  await expect(
    screen.getByTestId('message').filter({ hasText: 'Second of the open room' })
  ).toBeVisible({ timeout: 30_000 })
  await expect(first).toBeVisible()
})
