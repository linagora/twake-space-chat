import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

// Need (Clément, 2026-11-20), from a user: « I replied to the message, but
// having a thread there would have been a better choice ». The hover of a
// message offers « Start a thread » between Reply and « … », where the menu
// offers it, and opens the thread of that message.

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the hover of a message starts a thread on it, a click away', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const room = `Hover thread ${stamp}`
  const root = `Who brings the cake ${stamp}`
  const reply = `I do ${stamp}`
  await createRoom(room, root)
  await signIn(fixtures)
  await openRoom(fixtures, room)

  const message = screen
    .getByTestId('timeline')
    .first()
    .getByTestId('message')
    .filter({ hasText: root })
  await expect(message).toBeVisible({ timeout: 30_000 })
  await message.getByTestId('message-hover').hover()
  const start = message.getByTestId('message-start-thread-quick')
  await expect(start).toBeVisible()
  await expect(start).toHaveAccessibleName('Start a thread')

  // The thread of that message opens, ready to type in (D509)
  await start.click()
  const panel = screen.getByTestId('thread-panel')
  await expect(panel).toContainText(root)
  await expect(panel.getByTestId('composer-input')).toBeFocused()

  // Inside the thread window no thread starts from the hover
  await panel.getByTestId('message').filter({ hasText: root }).hover()
  await expect(panel.getByTestId('message-start-thread-quick')).toHaveCount(0)

  // Once the thread has a reply, its card opens it: no more button
  await panel.getByTestId('composer-input').fill(reply)
  await panel.getByTestId('composer-send').click()
  await expect(message.getByTestId('thread-card')).toBeVisible({
    timeout: 30_000
  })
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(panel).toHaveCount(0)
  await message.getByTestId('message-hover').hover()
  await expect(message.getByTestId('message-more')).toBeVisible()
  await expect(message.getByTestId('message-start-thread-quick')).toHaveCount(0)
})
