import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoomWithOldMessage } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the toolbar of a message exists under the pointer only, and the room holds one at most', async ({
  app,
  browser,
  screen
}) => {
  const name = `Lazy toolbar ${String(Date.now())}`
  await createRoomWithOldMessage(name, 'The first message', 11)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const messages = screen.getByTestId('message')
  await expect(messages.last()).toBeVisible({ timeout: 30_000 })
  expect(await messages.count()).toBeGreaterThanOrEqual(12)

  await browser.mouse.move(0, 0)
  await expect(screen.getByRole('button', { name: 'Reply' })).toHaveCount(0)
  await expect(screen.getByTestId('message-more')).toHaveCount(0)

  await messages.last().hover()
  await expect(
    messages.last().getByRole('button', { name: 'Reply' }).first()
  ).toBeVisible()
  expect(await toolbarMessages(browser)).toBe(1)

  await browser.mouse.move(0, 0)
  await expect(screen.getByRole('button', { name: 'Reply' })).toHaveCount(0)
  expect(await toolbarMessages(browser)).toBe(0)

  await messages.first().hover()
  await expect(
    messages.first().getByRole('button', { name: 'Reply' }).first()
  ).toBeVisible()
  expect(await toolbarMessages(browser)).toBe(1)
})

function toolbarMessages(browser: {
  evaluate: <T>(fn: () => T) => Promise<T>
}): Promise<number> {
  return browser.evaluate(
    () =>
      Array.from(document.querySelectorAll('[data-message]')).filter(
        row =>
          row.querySelector(
            '[data-message-toolbar] button, [data-message-hover-reactions] button'
          ) !== null
      ).length
  )
}
