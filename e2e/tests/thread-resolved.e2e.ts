import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user marks a thread resolved, sees the check, then reopens it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Resolve ${stamp}`
  const root = `Fix the build ${stamp}`
  const roomId = await createRoom(room, `Hello ${stamp}`)
  const rootId = await bobSays(roomId, root)
  await bobSays(roomId, `Looking ${stamp}`, rootId)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)

  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const panel = screen.getByTestId('thread-panel')
  await panel.getByTestId('composer-input').fill(`Done ${stamp}`)
  await panel.getByTestId('composer-send').click()
  await expect(panel).toContainText(`Done ${stamp}`)
  await expect(panel.getByTestId('thread-resolved')).toHaveCount(0)

  await panel.getByTestId('thread-menu').click()
  await screen.getByRole('menuitem', { name: 'Mark as resolved' }).click()
  await expect(panel.getByTestId('thread-resolved')).toBeVisible()
  await panel.getByRole('button', { name: 'Close' }).click()
  await bobSays(roomId, `Thanks ${stamp}`, rootId)

  await screen.getByTestId('nav-activity').click()
  const card = screen.getByTestId('activity-thread').filter({ hasText: root })
  await expect(card.getByTestId('thread-resolved')).toBeVisible()

  await card.click()
  await panel.getByTestId('thread-menu').click()
  await screen.getByRole('menuitem', { name: 'Reopen the thread' }).click()
  await expect(panel.getByTestId('thread-resolved')).toHaveCount(0)
})
