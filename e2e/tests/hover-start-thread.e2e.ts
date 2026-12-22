import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

const drawnIn = (selector: string): string | null =>
  document.querySelector(`${selector} svg path`)?.getAttribute('d') ?? null

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the hover of a message starts a thread on it, a click away', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Hover thread ${stamp}`
  const root = `Who brings the cake ${stamp}`
  const reply = `I do ${stamp}`
  await createRoom(room, root)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)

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

  const logo = await browser.evaluate(
    drawnIn,
    '[data-testid="message-start-thread-quick"]'
  )
  expect(logo).not.toBeNull()
  await message.getByTestId('message-more').click()
  await expect(screen.getByTestId('message-start-thread')).toBeVisible()
  expect(
    await browser.evaluate(drawnIn, '[data-testid="message-start-thread"]')
  ).toBe(logo)
  await browser.keyboard.press('Escape')
  await expect(screen.getByTestId('message-start-thread')).toHaveCount(0)
  await message.getByTestId('message-hover').hover()

  await start.click()
  const panel = screen.getByTestId('thread-panel')
  await expect(panel).toContainText(root)
  await expect(panel.getByTestId('composer-input')).toBeFocused()

  await panel.getByTestId('message').filter({ hasText: root }).hover()
  await expect(panel.getByTestId('message-start-thread-quick')).toHaveCount(0)

  await panel.getByTestId('composer-input').fill(reply)
  await panel.getByTestId('composer-send').click()
  await expect(message.getByTestId('thread-card')).toBeVisible({
    timeout: 30_000
  })
  expect(
    await browser.evaluate(
      drawnIn,
      '[data-testid="thread-card"] [data-testid="thread-icon"]'
    )
  ).toBe(logo)
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(panel).toHaveCount(0)
  await message.getByTestId('message-hover').hover()
  await expect(message.getByTestId('message-more')).toBeVisible()
  await expect(message.getByTestId('message-start-thread-quick')).toHaveCount(0)
})
