import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('Escape in an open thread window folds it, the draft kept', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Escape window ${stamp}`
  const reply = `Escape window reply ${stamp}`
  const draft = `Escape window draft ${stamp}`
  await createRoom(room, `Escape window root ${stamp}`, [reply])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await expect(threadWindow).toContainText(reply, { timeout: 30_000 })

  await screen.getByTestId('composer-input').first().click()
  await browser.keyboard.press('Escape')
  await expect(threadWindow).toHaveAttribute('data-minimized', 'false')

  const field = threadWindow.getByTestId('composer-input')
  await field.click()
  await field.fill('@bo')
  await expect(screen.getByTestId('mention-suggestions')).toBeVisible()
  await browser.keyboard.press('Escape')
  await expect(screen.getByTestId('mention-suggestions')).toHaveCount(0)
  await expect(threadWindow).toHaveAttribute('data-minimized', 'false')

  await field.fill(draft)
  await browser.keyboard.press('Escape')
  await expect(threadWindow).toHaveCount(1)
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true')
  await expect(threadWindow.getByTestId('timeline')).toBeHidden()
  await browser.keyboard.press('Enter')
  await expect(threadWindow).toHaveAttribute('data-minimized', 'false')
  await expect(threadWindow.getByTestId('composer-input')).toContainText(draft)

  await threadWindow
    .getByRole('button', { name: 'Minimize the thread' })
    .click()
  await threadWindow
    .getByRole('button', { name: 'Restore the thread' })
    .first()
    .focus()
  await browser.keyboard.press('Escape')
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true')
})

test('Escape in an expanded thread gives the middle column back to the room, the thread folded in its window', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Escape expand ${stamp}`
  const root = `Escape expand root ${stamp}`
  const reply = `Escape expand reply ${stamp}`
  const draft = `Escape expand draft ${stamp}`
  await createRoom(room, root, [reply])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await expect(threadWindow).toContainText(reply, { timeout: 30_000 })
  await threadWindow.getByRole('button', { name: 'Expand the thread' }).click()
  await expect(threadWindow).toHaveCount(0)
  const main = screen.getByRole('main')
  await expect(
    main.getByRole('button', { name: 'Shrink the thread' })
  ).toBeVisible()

  await screen.getByTestId('room-list-search').click()
  await browser.keyboard.press('Escape')
  await expect(
    main.getByRole('button', { name: 'Shrink the thread' })
  ).toBeVisible()

  const field = main.getByTestId('composer-input')
  await field.click()
  await field.fill(draft)
  await browser.keyboard.press('Escape')

  await expect(
    main.getByRole('button', { name: 'Shrink the thread' })
  ).toHaveCount(0)
  await expect(
    main.getByTestId('message').filter({ hasText: root }).first()
  ).toBeVisible()
  await expect(main.getByTestId('composer-input')).toBeFocused()
  await expect(main.getByTestId('composer-input')).not.toContainText(draft)
  await expect(threadWindow).toHaveCount(1)
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true')
  await threadWindow
    .getByRole('button', { name: 'Restore the thread' })
    .first()
    .click()
  await expect(threadWindow.getByTestId('composer-input')).toContainText(draft)
})

test('Escape cancels the correction of a reply first, then leaves the thread', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Escape edit ${stamp}`
  const reply = `Escape edit reply ${stamp}`
  const own = `Escape edit own ${stamp}`
  await createRoom(room, `Escape edit root ${stamp}`, [reply])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await expect(threadWindow).toContainText(reply, { timeout: 30_000 })
  const field = threadWindow.getByTestId('composer-input')
  await field.fill(own)
  await threadWindow.getByTestId('composer-send').click()
  await expect(threadWindow.getByTestId('timeline')).toContainText(own, {
    timeout: 30_000
  })

  await field.click()
  await browser.keyboard.press('ArrowUp')
  await expect(threadWindow.getByTestId('composer-context')).toBeVisible()
  await browser.keyboard.press('Escape')
  await expect(threadWindow.getByTestId('composer-context')).toBeHidden()
  await expect(threadWindow).toHaveAttribute('data-minimized', 'false')

  await browser.keyboard.press('Escape')
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true')
  await expect(threadWindow.getByTestId('timeline')).toBeHidden()
})
