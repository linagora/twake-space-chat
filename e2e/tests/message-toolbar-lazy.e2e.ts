// Performance, 2026-12-04: the hover toolbar of a message (Reply, « … », the
// quick reactions) is mounted only for the message the pointer is on, not for
// each of the room (some 600 React fibers and 50 DOM nodes a message).
// Written, not run here: the e2e suite runs at night (D616).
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

  // The pointer is on none: no message holds a button of its toolbar
  await browser.mouse.move(0, 0)
  await expect(screen.getByRole('button', { name: 'Reply' })).toHaveCount(0)
  await expect(screen.getByTestId('message-more')).toHaveCount(0)

  // The pointer on a message: its Reply is there, and no other message has one
  await messages.last().hover()
  await expect(
    messages.last().getByRole('button', { name: 'Reply' }).first()
  ).toBeVisible()
  expect(await toolbarMessages(browser)).toBe(1)

  // The pointer away: the toolbar goes
  await browser.mouse.move(0, 0)
  await expect(screen.getByRole('button', { name: 'Reply' })).toHaveCount(0)
  expect(await toolbarMessages(browser)).toBe(0)

  // Another message: the toolbar follows, still one message at most
  await messages.first().hover()
  await expect(
    messages.first().getByRole('button', { name: 'Reply' }).first()
  ).toBeVisible()
  expect(await toolbarMessages(browser)).toBe(1)
})

/** How many messages of the page hold a button of their toolbar in the DOM. */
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
