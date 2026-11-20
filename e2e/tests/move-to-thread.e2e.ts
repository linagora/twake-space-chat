// Clément, 2026-11-20: a user replied to a message in the main timeline but a
// thread would have been better. « … » › « Move to thread » copies the reply
// into the thread of the message it quotes, deletes the original for
// everyone, and opens the window of that thread. Matrix cannot change the
// relation of a sent event: the copy is a new message of the thread.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a reply moved to a thread leaves the conversation for the thread of the message it answered', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const room = `Move ${stamp}`
  const root = `Where do we eat ${stamp}?`
  const answer = `At noon downstairs ${stamp}`
  await createRoom(room, root)
  await signIn(fixtures)
  await openRoom(fixtures, room)

  // Alice answers bob's message in the conversation, by a reply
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

  // A thread would have been better
  await reply.getByTestId('message-hover').hover()
  await reply.getByTestId('message-more').click()
  await expect(screen.getByTestId('message-move-to-thread')).toHaveText(
    'Move to thread'
  )
  await screen.getByTestId('message-move-to-thread').click()

  // The window of the thread opens, the answer in it, as written by alice:
  // neither a quote nor a forward
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await expect(threadWindow).toContainText(answer, { timeout: 30_000 })
  await expect(threadWindow).toContainText(root)
  await expect(threadWindow.getByTestId('message-quote')).toHaveCount(0)
  await expect(threadWindow.getByTestId('message-forwarded-mark')).toHaveCount(
    0
  )

  // The conversation no longer holds the reply: no quote is left in it, the
  // message answered carries the card of its thread
  const timeline = screen.getByTestId('timeline').first()
  await expect(timeline.getByTestId('message-quote')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(timeline.getByTestId('thread-card')).toContainText(answer)
})

test('a message that answers nothing, or of someone else, offers no move to a thread', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const room = `No move ${stamp}`
  const root = `Bob speaks ${stamp}`
  const mine = `Alice speaks ${stamp}`
  await createRoom(room, root)
  await signIn(fixtures)
  await openRoom(fixtures, room)
  await screen.getByTestId('composer-input').fill(mine)
  await screen.getByTestId('composer-send').click()

  for (const text of [root, mine]) {
    const message = screen.getByTestId('message').filter({ hasText: text })
    await message.getByTestId('message-hover').hover({ timeout: 30_000 })
    await message.getByTestId('message-more').click()
    await expect(screen.getByTestId('message-copy-link')).toBeVisible()
    await expect(screen.getByTestId('message-move-to-thread')).toHaveCount(0)
    await browser.keyboard.press('Escape')
  }
})
