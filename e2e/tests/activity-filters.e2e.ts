// The chips of the activity view (DECISION.md Dxxx): Mentions keeps the
// mentions, Unread the unread rooms; « Mark all read » empties Unread.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { bobMentionsAlice, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the chips filter the activity, and Mark all read empties Unread', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const name = `Filters ${stamp}`
  const roomId = await createRoom(name, `Hello ${stamp}`)
  await bobMentionsAlice(roomId, `alice, look ${stamp}`)
  await signIn(fixtures)

  await screen.getByTestId('open-activity').click()
  const mention = screen
    .getByTestId('activity-mention')
    .filter({ hasText: stamp })
  const unread = screen.getByTestId('inbox-room').filter({ hasText: name })
  // All merges both
  await expect(mention).toBeVisible({ timeout: 30_000 })
  await expect(unread).toBeVisible()

  await screen.getByTestId('activity-filter-mentions').click()
  await expect(mention).toBeVisible()
  await expect(unread).toHaveCount(0)

  await screen.getByTestId('activity-filter-unread').click()
  await expect(unread).toBeVisible()
  await expect(mention).toHaveCount(0)

  await screen.getByTestId('inbox-mark-all-read').click()
  await expect(screen.getByTestId('inbox-room')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('activity-empty')).toBeVisible()
})
