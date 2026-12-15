// A call nobody answered shows in the activity, on its count and in the
// conversation (DECISION.md D577). Opening the room reads it.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { bobRings, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a missed call shows in the activity and in its room, then counts no more', async ({
  app,
  browser,
  screen
}) => {
  const name = `Missed ${String(Date.now())}`
  const roomId = await createRoom(name, 'Before the call')
  await signIn({ app, browser, screen })
  await bobRings(roomId)

  await screen.getByTestId('nav-activity').click()
  const row = screen
    .getByTestId('activity-missed_call')
    .filter({ hasText: name })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('activity-count')).toBeVisible()

  await row.getByRole('button').first().click()
  await expect(screen.getByText('Missed call')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('nav-activity').click()
  await expect(screen.getByTestId('activity-count')).toHaveCount(0, {
    timeout: 30_000
  })
  // Read, it stays listed, as a mention read does
  await expect(row).toBeVisible()
})
