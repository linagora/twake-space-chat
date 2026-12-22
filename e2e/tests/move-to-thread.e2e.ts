import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a reply moved to a thread leaves the conversation for the thread of the message it answered', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Move ${stamp}`
  const root = `Where do we eat ${stamp}?`
  const answer = `At noon downstairs ${stamp}`
  await createRoom(room, root)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)

  const question = screen.getByTestId('message').filter({ hasText: root })
  await question.getByTestId('message-hover').hover({ timeout: 30_000 })
  await question.getByTestId('message-more').click()
  await screen.getByTestId('message-reply').click()
  await screen.getByTestId('composer-input').fill(answer)
  await screen.getByTestId('composer-send').click()
  const reply = screen
    .getByTestId('message')
    .filter({ has: screen.getByTestId('message-quote') })
  await expect(reply).toContainText(answer, { timeout: 30_000 })

  await reply.getByTestId('message-hover').hover()
  await reply.getByTestId('message-more').click()
  await expect(screen.getByTestId('message-move-to-thread')).toHaveText(
    'Move to thread'
  )
  await screen.getByTestId('message-move-to-thread').click()

  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await expect(threadWindow).toContainText(answer, { timeout: 30_000 })
  await expect(threadWindow).toContainText(root)
  await expect(threadWindow.getByTestId('message-quote')).toHaveCount(0)
  await expect(threadWindow.getByTestId('message-forwarded-mark')).toHaveCount(
    0
  )

  const timeline = screen.getByTestId('timeline').first()
  await expect(timeline.getByTestId('message-quote')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(timeline.getByTestId('thread-card')).toContainText(answer)
})

test('a message that answers nothing moves into the thread chosen in the dialog', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Move pick ${stamp}`
  const root = `Trip plan ${stamp}`
  const mine = `I book the seats ${stamp}`
  await createRoom(room, root, [`Train at nine ${stamp}`])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  await screen.getByTestId('composer-input').fill(mine)
  await screen.getByTestId('composer-send').click()
  const message = screen.getByTestId('message').filter({ hasText: mine })
  await expect(message).toBeVisible({ timeout: 30_000 })

  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-move-to-thread').click()

  const dialog = screen.getByTestId('move-to-thread-dialog')
  await expect(dialog).toBeVisible()
  const option = dialog
    .getByTestId('move-to-thread-option')
    .filter({ hasText: root })
  await expect(option).toBeVisible({ timeout: 30_000 })
  await option.click()
  await expect(dialog).toHaveCount(0)

  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await expect(threadWindow).toContainText(root, { timeout: 30_000 })
  await expect(threadWindow).toContainText(mine)
  await expect(threadWindow.getByTestId('message-forwarded-mark')).toHaveCount(
    0
  )

  const timeline = screen.getByTestId('timeline').first()
  await expect(
    timeline.getByTestId('message').filter({ hasText: mine })
  ).toHaveCount(0, { timeout: 30_000 })
})

test('a message of someone else offers no move to a thread, one of the user does', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `No move ${stamp}`
  const root = `Bob speaks ${stamp}`
  const mine = `Alice speaks ${stamp}`
  await createRoom(room, root)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  await screen.getByTestId('composer-input').fill(mine)
  await screen.getByTestId('composer-send').click()

  for (const [text, offered] of [
    [root, 0],
    [mine, 1]
  ] as const) {
    const message = screen.getByTestId('message').filter({ hasText: text })
    await message.getByTestId('message-hover').hover({ timeout: 30_000 })
    await message.getByTestId('message-more').click()
    await expect(screen.getByTestId('message-copy-link')).toBeVisible()
    await expect(screen.getByTestId('message-move-to-thread')).toHaveCount(
      offered
    )
    await browser.keyboard.press('Escape')
  }
})
