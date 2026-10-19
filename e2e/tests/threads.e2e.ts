import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user starts a thread on a message, and finds it under its room', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const room = `Threaded ${stamp}`
  const root = `Plan of the week ${stamp}`
  const reply = `First answer ${stamp}`
  await createRoom(room, root)
  await signIn(fixtures)
  await openRoom(fixtures, room)

  // No thread yet: no card, the action of the message starts one
  // In the main timeline: the root shows in the thread panel too
  const message = screen
    .getByTestId('timeline')
    .first()
    .getByTestId('message')
    .filter({ hasText: root })
  await expect(message.getByTestId('thread-card')).toHaveCount(0)
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-start-thread').click()
  const panel = screen.getByTestId('thread-panel')
  await expect(panel).toContainText(root)
  // Closed without a reply: no thread, no card
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(panel).toHaveCount(0)
  await expect(message.getByTestId('thread-card')).toHaveCount(0)
  await expect(
    screen.getByTestId('thread-row').filter({ hasText: root })
  ).toHaveCount(0)
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-start-thread').click()
  await expect(panel).toContainText(root)

  // The composer of a thread completes as the room's does
  await panel.getByTestId('composer-input').fill(':smi')
  await expect(panel.getByTestId('emoji-suggestions')).toBeVisible()
  await panel.getByTestId('composer-input').fill(reply)
  await panel.getByTestId('composer-send').click()
  await expect(panel).toContainText(reply)
  // A thread now: its card under the message
  await expect(message.getByTestId('thread-card')).toBeVisible({
    timeout: 30_000
  })

  // Not in the room list; its card opens it again
  await expect(screen.getByTestId('thread-row')).toHaveCount(0)
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(panel).toHaveCount(0)
  // The menu still offers to reply in the thread, which opens it
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await expect(screen.getByTestId('message-start-thread')).toHaveText(
    'Reply in thread'
  )
  await screen.getByTestId('message-start-thread').click()
  await expect(screen.getByTestId('thread-panel')).toContainText(reply)
  await screen
    .getByTestId('thread-panel')
    .getByRole('button', { name: 'Close' })
    .click()
  await message.getByTestId('thread-card').click()
  await expect(screen.getByTestId('thread-panel')).toContainText(reply)
})
