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
  await screen.getByRole('button', { name: 'Start a thread' }).click()
  const panel = screen.getByTestId('thread-panel')
  await expect(panel).toContainText(root)
  // Closed without a reply: no thread, no card, no row under the room
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(panel).toHaveCount(0)
  await expect(message.getByTestId('thread-card')).toHaveCount(0)
  await expect(
    screen.getByTestId('thread-row').filter({ hasText: root })
  ).toHaveCount(0)
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByRole('button', { name: 'Start a thread' }).click()
  await expect(panel).toContainText(root)

  await panel.getByTestId('composer-input').fill(reply)
  await panel.getByTestId('composer-send').click()
  await expect(panel).toContainText(reply)
  // A thread now: its card under the message
  await expect(message.getByTestId('thread-card')).toBeVisible({
    timeout: 30_000
  })

  // Under its room in the list, as Discord shows it; it opens from there
  const threadRow = screen
    .getByTestId('thread-row')
    .filter({ hasText: `Plan of the week ${stamp}` })
  await expect(threadRow).toBeVisible({ timeout: 30_000 })
  await expect(threadRow).toHaveAttribute('aria-current', 'page')
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(panel).toHaveCount(0)
  // No more action to start one
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await expect(screen.getByTestId('message-copy-link')).toBeVisible()
  await expect(
    screen.getByRole('button', { name: 'Start a thread' })
  ).toHaveCount(0)
  await browser.keyboard.press('Escape')
  await threadRow.click()
  await expect(screen.getByTestId('thread-panel')).toContainText(reply)
})
